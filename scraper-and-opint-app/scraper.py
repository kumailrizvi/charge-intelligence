#!/usr/bin/env python3
"""
chrge permit scraper (formerly OPINT) - v3.1
  Cities: Toronto, Mississauga, Brampton, Caledon, Oakville, Burlington, Calgary, Edmonton, Vancouver, Winnipeg

What it does
  1. Pulls recent building permits from Toronto Open Data (CKAN datastore).
  2. Keeps only commercial / non-residential work: the permits that signal a
     business opening, moving or fitting out.
  3. Geocodes each permit with real coordinates from Toronto's Address Points
     dataset (permit GEO_ID == ADDRESS_POINT_ID). No random coordinates.
  4. Categorises with whole-word rules, scores each lead and records the reasons.
  5. Upserts into Supabase through the REST API (no supabase-py / pandas needed).

Usage
  python scraper.py                 # scrape and upsert to Supabase
  python scraper.py --dry-run       # scrape only, write permits.json
  python scraper.py --days 120      # look back 120 days (default 365)

Env
  SUPABASE_URL, SUPABASE_SERVICE_KEY   (service key only on the server / GitHub secret)
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

import requests

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:  # optional locally
    pass

log = logging.getLogger("scraper")

CKAN = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/"
PERMITS_PACKAGE = "building-permits-active-permits"
ADDRESS_PACKAGE = "address-points-municipal-toronto-one-address-repository"

BUILDING_PERMIT_TYPES = [
    "Building Additions/Alterations",
    "New Building",
    "Partial Permit",
    "Conditional Permit",
]

# Structure types that are homes. Skipped unless the proposed use is commercial.
RESIDENTIAL_STRUCTURES = re.compile(
    r"\b(sfd|semi|detached|townhouse|row house|apartment|multiple unit|duplex|triplex|"
    r"laneway|garden suite|residential|condo|stacked|rooming)\b", re.I)

COMMERCIAL_HINT = re.compile(
    r"\b(office|retail|store|shop|restaurant|take ?out|cafe|bakery|bar|clinic|medical|dental|"
    r"pharmacy|salon|spa|barber|fitness|gym|studio|daycare|child ?care|school|hotel|motel|"
    r"warehouse|industrial|commercial|mercantile|group (?:a|d|e|f)|bank|dealership|"
    r"car wash|garage|community|worship|church|mosque|temple|hospital|long term care|"
    r"personal service|tenant|fit[- ]?out|unit finish)\b", re.I)

# Whole-word category rules, checked in order against proposed use + structure + description.
CATEGORY_RULES = [
    ("dental",        r"dental|dentist|orthodont\w*"),
    ("medical",       r"medical|clinic|physician|walk[- ]?in|imaging|mri|x[- ]?ray|chiropract\w*|physiotherap\w*|optometr\w*|hospital|long term care"),
    ("restaurant",    r"restaurants?|eating establishment|take[- ]?out|cafe|coffee|bakery|kitchen|food (?:service|premises)|dining|eatery|qsr|bistro|pizzeria"),
    ("salon",         r"salons?|beauty|esthetics?|nail bar|spa|barber\w*|personal service shop"),
    ("fitness",       r"gym|fitness|pilates|yoga|crossfit|martial arts?|dance studio|recreation(?:al)?"),
    ("childcare",     r"child ?care|day ?care|nursery|montessori|early learning"),
    ("pharmacy",      r"pharmacy|drug ?store"),
    ("veterinary",    r"veterinar\w*|animal hospital|pet (?:clinic|store|grooming)"),
    ("entertainment", r"bar|nightclub|lounge|theatre|cinema|brewery|event (?:space|venue)|banquet hall|arcade|bowling"),
    ("auto",          r"car wash|auto(?:motive)? (?:repair|body|service)|repair garage|gas station|dealership|collision"),
    ("financial",     r"bank|credit union"),
    ("hotel",         r"hotel|motel"),
    ("education",     r"school|college|university|tutoring|learning cent(?:re|er)|classroom"),
    ("worship",       r"place of worship|church|mosque|temple|synagogue|gurdwara"),
    ("industrial",    r"warehouse|industrial|manufactur\w*|distribution|logistics|processing plant"),
    ("retail",        r"retail|store|shop|showroom|grocery|supermarket|mercantile"),
    ("office",        r"office|group d|business and personal"),
]
CATEGORY_RE = [(c, re.compile(r"\b(?:" + p + r")\b", re.I)) for c, p in CATEGORY_RULES]
HIGH_VALUE = {"restaurant", "medical", "dental", "salon", "fitness", "childcare", "pharmacy",
              "retail", "entertainment", "veterinary"}

STAGES = [
    ("refused",   r"refus|revoc|cancel|withdraw"),
    ("completed", r"closed|complete"),
    ("building",  r"inspection|^open$"),
    ("issued",    r"permit issued|revision issued|ready for issuance|issuance pending|not started"),
    ("applied",   r"."),
]

TENANT_HINT = re.compile(
    r"\b(new tenant|first tenant|tenant fit[- ]?up|fit[- ]?out|unit finish|tenant improvements?|fti|"
    r"for (?:a |the )?(?:new|proposed) (?:restaurant|clinic|retail|store|salon|gym|office))\b", re.I)
VACANT = re.compile(r"\b(vacant|shell|base building|unoccupied)\b", re.I)


# -- helpers ------------------------------------------------------------------

def session():
    s = requests.Session()
    s.headers["User-Agent"] = "chrge-permit-scraper/3.0"
    return s


def ckan(s, action, params, tries=4):
    for attempt in range(tries):
        try:
            r = s.get(CKAN + action, params=params, timeout=60)
            r.raise_for_status()
            body = r.json()
            if not body.get("success"):
                raise RuntimeError(body.get("error"))
            return body["result"]
        except Exception as e:  # network blips are common on this API
            if attempt == tries - 1:
                raise
            wait = 2 ** attempt
            log.warning("CKAN %s failed (%s); retrying in %ss", action, e, wait)
            time.sleep(wait)


def datastore_resource(s, package):
    """Resource ids can change when the city republishes; look it up each run."""
    pkg = ckan(s, "package_show", {"id": package})
    for res in pkg["resources"]:
        if res.get("datastore_active"):
            return res["id"]
    raise RuntimeError(f"No datastore resource for {package}")


def clean(v):
    return re.sub(r"\s+", " ", str(v or "")).strip()


def norm_use(v):
    v = re.sub(r"[^a-z0-9 ]", " ", clean(v).lower())
    return re.sub(r"\s+", " ", v).strip()


def parse_cost(v):
    digits = re.sub(r"[^\d.]", "", str(v or ""))
    if not digits:
        return None
    try:
        n = int(float(digits))
    except ValueError:
        return None
    return n if 0 < n < 5_000_000_000 else None


def sane_cost(n, permit_type):
    """Drop obvious data-entry errors: alterations over $50M are almost always typos."""
    if n and permit_type != "New Building" and n > 50_000_000:
        return None
    return n


def as_date(v):
    try:
        return datetime.strptime(clean(v)[:10], "%Y-%m-%d").date().isoformat()
    except ValueError:
        return None


def title_street(rec):
    parts = [clean(rec.get("STREET_NUM")), clean(rec.get("STREET_NAME")).title(),
             clean(rec.get("STREET_TYPE")).title(), clean(rec.get("STREET_DIRECTION")).upper()]
    return " ".join(p for p in parts if p)


def stage_of(status):
    st = clean(status).lower()
    for name, pat in STAGES:
        if re.search(pat, st):
            return name
    return "applied"


def category_of(*texts):
    """Check the most specific text first: proposed use, then structure, then description."""
    for text in texts:
        if not text:
            continue
        for cat, rx in CATEGORY_RE:
            if rx.search(text):
                return cat
    return "other"


def is_commercial(rec):
    structure = clean(rec.get("STRUCTURE_TYPE"))
    proposed = clean(rec.get("PROPOSED_USE"))
    desc = clean(rec.get("DESCRIPTION"))
    if any(float(rec.get(k) or 0) > 0 for k in ("ASSEMBLY", "BUSINESS_AND_PERSONAL_SERVICES", "MERCANTILE", "INDUSTRIAL")):
        return True
    if RESIDENTIAL_STRUCTURES.search(structure) and not COMMERCIAL_HINT.search(proposed):
        return False
    return bool(COMMERCIAL_HINT.search(proposed) or COMMERCIAL_HINT.search(structure) or TENANT_HINT.search(desc))


def score(p):
    s, why = 30, []
    if p["change_of_use"]:
        s += 25
        why.append(f"Change of use: {p['current_use'] or 'unknown'} to {p['proposed_use']}")
    elif VACANT.search(p["current_use"] or ""):
        s += 20
        why.append("Unit is currently vacant")
    if TENANT_HINT.search(p["description"]):
        s += 15
        why.append("Fit-out for a new tenant")
    if p["category"] in HIGH_VALUE:
        s += 10
    elif p["category"] == "office":
        s += 3
    cost = p.get("est_cost") or 0
    if cost >= 1_000_000:
        s += 15
        why.append(f"Large project, est. ${cost / 1e6:.1f}M")
    elif cost >= 50_000:
        s += 10 if cost >= 250_000 else 5
        why.append(f"Est. ${cost / 1e3:,.0f}K of work")
    if p["stage"] == "issued":
        s += 8
        why.append("Permit issued, work starting soon")
    elif p["stage"] == "building":
        s += 4
        why.append("Under construction")
    elif p["stage"] == "applied":
        s += 6
        why.append("Early stage: application under review")
    if p["application_date"]:
        if (date.today() - date.fromisoformat(p["application_date"])).days <= 30:
            s += 6
            why.append("Applied in the last 30 days")
    return min(s, 100), why


# -- fetch --------------------------------------------------------------------

def fetch_toronto(s, days):
    rid = datastore_resource(s, PERMITS_PACKAGE)
    cutoff = (date.today() - timedelta(days=days)).isoformat()
    filters = json.dumps({"PERMIT_TYPE": BUILDING_PERMIT_TYPES})
    out, offset, page = [], 0, 5000
    while True:
        res = ckan(s, "datastore_search", {
            "resource_id": rid, "filters": filters, "limit": page, "offset": offset,
            "sort": "APPLICATION_DATE desc",
        })
        recs = res["records"]
        if not recs:
            break
        out.extend(recs)
        oldest = min((r.get("APPLICATION_DATE") or "9999") for r in recs)
        log.info("  fetched %s building permits (oldest so far %s)", len(out), oldest)
        if oldest < cutoff or len(recs) < page:
            break
        offset += page
        time.sleep(0.3)
    return [r for r in out if (r.get("APPLICATION_DATE") or "") >= cutoff]


def geocode(s, geo_ids):
    rid = datastore_resource(s, ADDRESS_PACKAGE)
    ids = sorted({int(g) for g in geo_ids if str(g or "").strip().isdigit()})
    found = {}
    for i in range(0, len(ids), 150):
        chunk = ids[i:i + 150]
        res = ckan(s, "datastore_search", {
            "resource_id": rid, "limit": len(chunk) * 2,
            "filters": json.dumps({"ADDRESS_POINT_ID": chunk}),
            "fields": "ADDRESS_POINT_ID,WARD_NAME,geometry",
        })
        for r in res["records"]:
            try:
                lng, lat = json.loads(r["geometry"])["coordinates"][:2]
            except (KeyError, TypeError, ValueError):
                continue
            found[str(r["ADDRESS_POINT_ID"])] = {
                "lat": round(float(lat), 6), "lng": round(float(lng), 6), "ward": clean(r.get("WARD_NAME"))}
        time.sleep(0.2)
    log.info("  geocoded %s of %s addresses", len(found), len(ids))
    return found


def transform(rec, geo):
    stage = stage_of(rec.get("STATUS"))
    permit_num = clean(rec.get("PERMIT_NUM"))
    if stage == "refused" or not permit_num:
        return None
    revision = clean(rec.get("REVISION_NUM")) or "00"
    current_use, proposed_use = clean(rec.get("CURRENT_USE")), clean(rec.get("PROPOSED_USE"))
    desc, structure = clean(rec.get("DESCRIPTION")), clean(rec.get("STRUCTURE_TYPE"))
    g = geo.get(clean(rec.get("GEO_ID")), {})
    p = {
        "id": "TOR-" + re.sub(r"\s+", "-", permit_num) + "-" + revision,
        "permit_num": permit_num,
        "city": "Toronto",
        "address": title_street(rec),
        "postal_fsa": clean(rec.get("POSTAL")).upper() or None,
        "neighbourhood": g.get("ward") or None,
        "lat": g.get("lat"),
        "lng": g.get("lng"),
        "description": desc,
        "permit_type": clean(rec.get("PERMIT_TYPE")),
        "work_type": clean(rec.get("WORK")),
        "structure_type": structure,
        "current_use": current_use,
        "proposed_use": proposed_use,
        "change_of_use": bool(proposed_use) and norm_use(current_use) != norm_use(proposed_use),
        "est_cost": sane_cost(parse_cost(rec.get("EST_CONST_COST")), clean(rec.get("PERMIT_TYPE"))),
        "application_date": as_date(rec.get("APPLICATION_DATE")),
        "issued_date": as_date(rec.get("ISSUED_DATE")),
        "licence_date": as_date(rec.get("COMPLETED_DATE")),
        "status_raw": clean(rec.get("STATUS")),
        "stage": stage,
        "status": "licenced" if stage in ("issued", "building", "completed") else "pending",
        "category": category_of(proposed_use, structure, desc),
        "sqft": None,
        "source_url": "https://open.toronto.ca/dataset/building-permits-active-permits/",
        "scraped_at": datetime.now(timezone.utc).isoformat(),
    }
    m = re.search(r"(\d[\d,]{2,})\s*(?:sq\.?\s*ft|square feet|sf)\b", desc, re.I)
    if m:
        p["sqft"] = int(m.group(1).replace(",", ""))
    p["signal"], p["signal_reasons"] = score(p)
    # Keep the source record for audits, minus personal names.
    p["raw_data"] = {k: v for k, v in rec.items() if k not in ("BUILDER_NAME", "_id")}
    return p



# -- other cities ------------------------------------------------------------
# Each city publishes different fields. Every fetcher returns leads in the same
# shape as Toronto's, keeps non-residential work only, and drops noise permits
# (alarms, sprinklers, tents, demolitions) and finished or refused work.

NOISE = re.compile(r"\b(fire alarm|sprinkler|electromag\w*|mag ?lock|tent|air support|billboard|demolition|"
                   r"shoring|solar|antenna|telecom|fence|retaining wall|hoarding|swimming pool)\b", re.I)
CHANGE_RE = re.compile(r"\bchange (?:of |the )?use\b", re.I)
FROM_TO = re.compile(r"\bfrom (?:an? |the )?(?:existing )?([a-z][\w /&'-]{2,60}?) to (?:an? |the )?([a-z][\w /&'-]{2,60}?)(?=[.,;(]|$| with| and| including)", re.I)
APPLICANT_LINE = re.compile(r"^\s*(applicant|contractor|owner|agent|architect)\s*:.*$", re.I | re.M)


def iso(ms_or_text):
    if ms_or_text is None or ms_or_text == "":
        return None
    if isinstance(ms_or_text, (int, float)):
        return datetime.fromtimestamp(ms_or_text / 1000, timezone.utc).date().isoformat()
    return as_date(ms_or_text)


def make_lead(city, permit_num, address, area, lat, lng, desc, *, structure="", work="", current_use="",
              proposed_use="", cost=None, applied=None, issued=None, status_raw="", stage="issued", source_url=""):
    desc = clean(APPLICANT_LINE.sub("", desc or ""))
    change = bool(CHANGE_RE.search(desc)) or (bool(proposed_use) and norm_use(current_use) != norm_use(proposed_use) and bool(current_use))
    if change and not proposed_use:
        m = FROM_TO.search(desc)
        if m:
            current_use, proposed_use = m.group(1).strip(" -").title(), m.group(2).strip(" -").title()
    pid = re.sub(r"[^A-Za-z0-9-]+", "-", clean(permit_num)).strip("-")
    p = {
        "id": f"{city[:3].upper()}-{pid}",
        "permit_num": clean(permit_num),
        "city": city,
        "address": clean(address).title() if clean(address).isupper() else clean(address),
        "postal_fsa": None,
        "neighbourhood": area or None,
        "lat": round(float(lat), 6) if lat not in (None, "") else None,
        "lng": round(float(lng), 6) if lng not in (None, "") else None,
        "description": desc,
        "permit_type": "",
        "work_type": clean(work),
        "structure_type": clean(structure),
        "current_use": clean(current_use),
        "proposed_use": clean(proposed_use),
        "change_of_use": change,
        "est_cost": sane_cost(parse_cost(cost), "New Building" if re.search(r"\bnew\b", work or "", re.I) else ""),
        "application_date": applied,
        "issued_date": issued,
        "licence_date": None,
        "status_raw": clean(status_raw),
        "stage": stage,
        "status": "licenced" if stage in ("issued", "building", "completed") else "pending",
        "category": category_of(proposed_use, structure, desc),
        "sqft": None,
        "source_url": source_url,
        "scraped_at": datetime.now(timezone.utc).isoformat(),
    }
    p["signal"], p["signal_reasons"] = score(p)
    p["raw_data"] = {}
    return p


def arcgis_all(s, url, where, fields="*", page=2000, order="OBJECTID"):
    out, offset = [], 0
    while True:
        r = s.get(url + "/query", params={"where": where, "outFields": fields, "f": "json", "outSR": 4326,
                                          "resultOffset": offset, "resultRecordCount": page, "orderByFields": order},
                  timeout=90)
        r.raise_for_status()
        body = r.json()
        if "error" in body:
            raise RuntimeError(body["error"])
        feats = body.get("features", [])
        out.extend(feats)
        if len(feats) < page:
            return out
        offset += page
        time.sleep(0.3)


def socrata_all(s, url, where, order, page=5000):
    out, offset = [], 0
    while True:
        r = s.get(url, params={"$where": where, "$order": order, "$limit": page, "$offset": offset}, timeout=90)
        r.raise_for_status()
        rows = r.json()
        out.extend(rows)
        if len(rows) < page:
            return out
        offset += page
        time.sleep(0.3)


def fetch_mississauga(s, days):
    url = "https://services6.arcgis.com/hM5ymMLbxIyWTjn2/ArcGIS/rest/services/Issued_Building_Permits/FeatureServer/0"
    since = (date.today() - timedelta(days=days)).isoformat()
    feats = arcgis_all(s, url, f"APPLICATION_DATE >= DATE '{since}' AND FILE_TYPE <> 'RESIDENTIAL'")
    out = []
    for f in feats:
        a = f["attributes"]
        if "COMPLETED" in clean(a.get("STATUS")).upper():
            continue
        scope, desc = clean(a.get("SCOPE")), clean(a.get("DESCRIPTION"))
        if NOISE.search(scope + " " + desc):
            continue
        sign = "SIGN" in scope.upper()
        lead = make_lead("Mississauga", a.get("BP_NO"), clean(a.get("ADDRESS")) + (f", Unit {a['UNIT_NO']}" if a.get("UNIT_NO") else ""),
                         f"Mississauga Ward {a['WARD']}" if a.get("WARD") else "Mississauga",
                         a.get("LATITUDE"), a.get("LONGITUDE"), desc, structure=clean(a.get("BLDG_TYPE")), work=scope,
                         cost=a.get("EST_CON_VALUE"), applied=iso(a.get("APPLICATION_DATE")), issued=iso(a.get("ISSUE_DATE")),
                         status_raw=a.get("STATUS"), stage="issued",
                         source_url="https://data.mississauga.ca/")
        if sign:
            lead["signal_reasons"].insert(0, "New business signage: tenant opening soon")
            lead["signal"] = min(100, lead["signal"] + 10)
        out.append(lead)
    return out


def fetch_brampton(s, days):
    url = "https://maps1.brampton.ca/arcgis/rest/services/BuildingPermit/Building_Permits/MapServer/0"
    since = (date.today() - timedelta(days=days)).isoformat()
    feats = arcgis_all(s, url, f"INDATE >= DATE '{since}'")
    out = []
    for f in feats:
        a, g = f["attributes"], f.get("geometry") or {}
        sub, work = clean(a.get("SUBDESC")), clean(a.get("WORKDESC"))
        commercial = re.match(r"^[A-F]\d?:", sub) and not sub.startswith("C:")
        commercial = commercial or re.search(r"unit finish|shell building", work, re.I)
        if not commercial or NOISE.search(work):
            continue
        st = clean(a.get("STATUSDESC")).lower()
        if "occupancy" in st:
            continue
        stage = "issued" if st in ("issued", "ready to issue") else "applied"
        use = re.sub(r"^[A-F]\d?:\s*", "", sub)
        out.append(make_lead("Brampton", a.get("PERMITNUMBER"), clean(a.get("ADDRESS")).split(", Brampton")[0], "Brampton",
                             g.get("y"), g.get("x"), f"{work}: {use}" if use else work, structure=use, work=work,
                             proposed_use=use if "change of use" in work.lower() else "",
                             applied=iso(a.get("INDATE")), issued=iso(a.get("ISSUEDATE")), status_raw=a.get("STATUSDESC"),
                             stage=stage, source_url="https://geohub.brampton.ca/"))
    return out


def fetch_calgary(s, days):
    since = (date.today() - timedelta(days=days)).isoformat()
    rows = socrata_all(s, "https://data.calgary.ca/resource/c2es-76ed.json",
                       f"applieddate >= '{since}' AND permitclassgroup in ('Commercial','Industrial')", "applieddate DESC")
    out = []
    for r in rows:
        st = clean(r.get("statuscurrent")).lower()
        if any(k in st for k in ("refused", "cancel", "expired", "completed")):
            continue
        work, cls = clean(r.get("workclass")), re.sub(r"^\d+\s*-\s*", "", clean(r.get("permitclass")))
        desc = clean(r.get("description")) or f"{work} - {cls}"
        if NOISE.search(work + " " + desc) or work in ("Repair", "Fire/ Security Alarm", "Demolition", "Temporary"):
            continue
        stage = "issued" if "issued" in st else "applied"
        out.append(make_lead("Calgary", r.get("permitnum"), r.get("originaladdress"), clean(r.get("communityname")).title(),
                             r.get("latitude"), r.get("longitude"), desc, structure=cls, work=work, proposed_use=cls if work == "New" else "",
                             cost=r.get("estprojectcost"), applied=as_date(r.get("applieddate")), issued=as_date(r.get("issueddate")),
                             status_raw=r.get("statuscurrent"), stage=stage, source_url="https://data.calgary.ca/d/c2es-76ed"))
    return out


def fetch_edmonton(s, days):
    since = (date.today() - timedelta(days=days)).isoformat()
    rows = socrata_all(s, "https://data.edmonton.ca/resource/24uj-dj8v.json",
                       f"issue_date >= '{since}' AND job_category = 'Commercial Final'", "issue_date DESC")
    out = []
    for r in rows:
        desc = clean(r.get("job_description")).lstrip("* ")
        if NOISE.search(desc) or r.get("latitude") is None:
            continue
        structure = re.sub(r"\s*\(\d+\)$", "", clean(r.get("building_type")))
        out.append(make_lead("Edmonton", r.get("row_id"), r.get("address"), clean(r.get("neighbourhood")).title(),
                             r.get("latitude"), r.get("longitude"), desc, structure=structure, work=clean(r.get("work_type")),
                             cost=r.get("construction_value"), applied=as_date(r.get("permit_date")), issued=as_date(r.get("issue_date")),
                             status_raw="Issued", stage="issued", source_url="https://data.edmonton.ca/d/24uj-dj8v"))
    return out


RES_VAN = re.compile(r"dwelling|house|duplex|laneway|apartment|residential|suite|townhouse|not applicable|park or playground", re.I)


def fetch_vancouver(s, days):
    since = (date.today() - timedelta(days=days)).isoformat()
    base = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/issued-building-permits/records"
    out, offset = [], 0
    while offset < 9900:
        r = s.get(base, params={"where": f"issuedate >= date'{since}'", "order_by": "issuedate desc", "limit": 100, "offset": offset}, timeout=60)
        r.raise_for_status()
        recs = r.json().get("results", [])
        for rec in recs:
            use = clean(rec.get("specificusecategory"))
            if not use or RES_VAN.search(use):
                continue
            desc = clean(APPLICANT_LINE.sub("", rec.get("projectdescription") or ""))
            work = clean(rec.get("typeofwork"))
            if NOISE.search(work + " " + desc[:200]) or "salvage" in work.lower():
                continue
            geo = ((rec.get("geom") or {}).get("geometry") or {}).get("coordinates") or [None, None]
            out.append(make_lead("Vancouver", rec.get("permitnumber"), clean(rec.get("address")).split(", Vancouver")[0],
                                 clean(rec.get("geolocalarea")), geo[1], geo[0], desc, structure=use, work=work,
                                 cost=rec.get("projectvalue"), applied=as_date(rec.get("permitnumbercreateddate")),
                                 issued=as_date(rec.get("issuedate")), status_raw="Issued", stage="issued",
                                 source_url="https://opendata.vancouver.ca/explore/dataset/issued-building-permits/"))
        if len(recs) < 100:
            break
        offset += 100
        time.sleep(0.15)
    return out


def fetch_winnipeg(s, days):
    since = (date.today() - timedelta(days=days)).isoformat()
    rows = socrata_all(s, "https://data.winnipeg.ca/resource/it4w-cpf4.json",
                       f"issue_date >= '{since}' AND permit_group = 'Non-Residential'", "issue_date DESC")
    out = []
    for r in rows:
        work, ptype, sub = clean(r.get("work_type")), clean(r.get("permit_type")), clean(r.get("sub_type"))
        if NOISE.search(f"{work} {ptype} {sub}") or "status" in r and "cancel" in clean(r.get("status")).lower():
            continue
        loc = r.get("location") or {}
        addr = " ".join(x for x in [clean(r.get("street_number")), clean(r.get("street_name")).title(), clean(r.get("street_type")).title()] if x)
        if r.get("unit_number"):
            addr += f", Unit {clean(r.get('unit_number'))}"
        desc = f"{work} - {ptype}" + (f" ({sub})" if sub else "")
        out.append(make_lead("Winnipeg", r.get("permit_number"), addr, clean(r.get("neighbourhood_name")).title(),
                             loc.get("latitude"), loc.get("longitude"), desc, structure=f"{ptype} {sub}".strip(), work=work,
                             applied=as_date(r.get("application_received_date")), issued=as_date(r.get("issue_date")),
                             status_raw=r.get("status"), stage="issued", source_url="https://data.winnipeg.ca/d/it4w-cpf4"))
    return out


RES_OAK = re.compile(r"^(house|deck|accessory|apartments|solar|multiple house|live/work|retirement)", re.I)


def fetch_oakville(s, days):
    url = "https://services5.arcgis.com/QJebCdoMf4PF8fJP/arcgis/rest/services/Building_Permits/FeatureServer/0"
    since = (date.today() - timedelta(days=days)).isoformat()
    feats = arcgis_all(s, url, f"INDATE >= DATE '{since}'", order="OBJECTID_1")
    out = []
    for f in feats:
        a, g = f["attributes"], f.get("geometry") or {}
        sub, work, st = clean(a.get("Subtype")), clean(a.get("Worktype")), clean(a.get("Status")).lower()
        if not sub or RES_OAK.search(sub) or any(k in st for k in ("closed", "cancel", "occupancy")):
            continue
        desc = clean(a.get("FOLDERDESCRIPTION")) or f"{work}: {sub}"
        if NOISE.search(desc[:160]):
            continue
        use = re.sub(r"\s*\(.*?\)\s*", " ", sub).strip()
        out.append(make_lead("Oakville", a.get("CUSTOMFOLDERNUMBER"), a.get("FOLDERNAME"), "Oakville", g.get("y"), g.get("x"), desc,
                             structure=use, work=work, cost=a.get("Construction_Value"), applied=iso(a.get("INDATE")),
                             issued=iso(a.get("ISSUEDATE")), status_raw=a.get("Status"), stage="issued" if st == "issued" else "applied",
                             proposed_use=use if sub.lower() != "vacant" and re.search(r"new|change", work, re.I) else "",
                             source_url="https://www.oakville.ca/"))
    return out


def fetch_burlington(s, days):
    url = "https://mapping.burlington.ca/arcgisweb/rest/services/COB/Permits/MapServer/1"
    since = (date.today() - timedelta(days=days)).isoformat()
    feats = arcgis_all(s, url, f"INDATE >= DATE '{since}' AND FOLDERTYPE IN ('CP Commercial','IP Industrial','GP Institutional/Government')")
    out = []
    for f in feats:
        a, g = f["attributes"], f.get("geometry") or {}
        st = clean(a.get("FOLDERSTATUSDESC")).lower()
        if st in ("final", "cancelled", "closed"):
            continue
        work, sub = clean(a.get("WORKDESC")), clean(a.get("SUBDESC"))
        desc = f"{work}: {sub}" if sub else work
        if NOISE.search(desc):
            continue
        ward = a.get("PROPINFOVALUE_WARD")
        out.append(make_lead("Burlington", a.get("FILENO"), clean(a.get("ADDRESS")).rstrip(". "), f"Burlington Ward {ward}" if ward else "Burlington",
                             g.get("y"), g.get("x"), desc, structure=re.sub(r"^[A-Z]{2}\s+", "", clean(a.get("FOLDERTYPE"))) + (f" {sub}" if sub else ""),
                             work=work, cost=a.get("CONSTRUCTVALUE"), applied=iso(a.get("INDATE")), issued=iso(a.get("ISSUEDATE")),
                             status_raw=a.get("FOLDERSTATUSDESC"), stage="issued" if st == "issued" else "applied",
                             source_url="https://www.burlington.ca/"))
    return out


def fetch_caledon(s, days):
    url = "https://utility.arcgis.com/usrsvcs/servers/51b993780db441b083808ed0bd59a554/rest/services/AGOL/MiscLayers/MapServer/0"
    since = (date.today() - timedelta(days=days)).isoformat()
    feats = arcgis_all(s, url, f"INDATE >= DATE '{since}' AND FOLDERTYPE IN ('COMM','INDU','ASSM','SIGN')", page=1000)
    out = []
    for f in feats:
        a, g = f["attributes"], f.get("geometry") or {}
        st = clean(a.get("STATUSDESC")).lower()
        if any(k in st for k in ("closed", "cancel", "revok")):
            continue
        use = clean(a.get("STATCANBUILDINGCODEDESC")) or clean(a.get("SUBDESC"))
        desc = clean(a.get("FOLDERDESCRIPTION")) or f"{clean(a.get('WORKDESC'))}: {use}"
        if NOISE.search(desc[:160]):
            continue
        lead = make_lead("Caledon", a.get("CUSTOMFOLDERNUMBER"), clean(a.get("FULLADDRESS")) or clean(a.get("FOLDERNAME")), "Caledon",
                         g.get("y"), g.get("x"), desc, structure=use, work=clean(a.get("WORKDESC")), cost=a.get("CONSTVALUE"),
                         applied=iso(a.get("INDATE")), issued=iso(a.get("ISSUEDATE")), status_raw=a.get("STATUSDESC"),
                         stage="issued" if st in ("issued", "ready to issue") else "applied", source_url="https://www.caledon.ca/")
        if a.get("FOLDERTYPE") == "SIGN":
            lead["signal_reasons"].insert(0, "New business signage: tenant opening soon")
            lead["signal"] = min(100, lead["signal"] + 10)
        out.append(lead)
    return out


CITY_FETCHERS = {
    "mississauga": fetch_mississauga, "brampton": fetch_brampton, "caledon": fetch_caledon,
    "oakville": fetch_oakville, "burlington": fetch_burlington, "calgary": fetch_calgary,
    "edmonton": fetch_edmonton, "vancouver": fetch_vancouver, "winnipeg": fetch_winnipeg,
}


# -- upsert -------------------------------------------------------------------

def upsert(rows, url, key):
    endpoint = url.rstrip("/") + "/rest/v1/permits?on_conflict=id"
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
               "Prefer": "resolution=merge-duplicates,return=minimal"}
    s = session()
    for i in range(0, len(rows), 500):
        batch = rows[i:i + 500]
        r = s.post(endpoint, headers=headers, data=json.dumps(batch), timeout=90)
        if r.status_code >= 300:
            raise RuntimeError(f"Supabase upsert failed ({r.status_code}): {r.text[:500]}")
        log.info("  upserted %s/%s", min(i + 500, len(rows)), len(rows))


# -- main ---------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="write permits.json instead of upserting")
    ap.add_argument("--days", type=int, default=365, help="look-back window by application date")
    ap.add_argument("--out", default="permits.json")
    ap.add_argument("--cities", nargs="*", help="limit extra cities, e.g. --cities calgary edmonton (Toronto always runs)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    s = session()
    log.info("Toronto: fetching building permits from the last %s days", args.days)
    raw = fetch_toronto(s, args.days)
    commercial = [r for r in raw if is_commercial(r)]
    log.info("  %s building permits, %s commercial", len(raw), len(commercial))
    geo = geocode(s, [r.get("GEO_ID") for r in commercial])

    rows, seen = [], set()
    failed_cities = []
    for rec in commercial:
        p = transform(rec, geo)
        if p and p["id"] not in seen:
            seen.add(p["id"])
            rows.append(p)

    for name, fn in CITY_FETCHERS.items():
        if args.cities and name not in args.cities:
            continue
        try:
            leads = fn(s, args.days)
        except Exception as e:  # one broken city must not stop the run
            log.error("%s failed: %s", name.title(), e)
            failed_cities.append(name)
            continue
        added = 0
        for p in leads:
            if p["id"] not in seen:
                seen.add(p["id"])
                rows.append(p)
                added += 1
        log.info("%s: %s leads", name.title(), added)
    if failed_cities:
        raise RuntimeError(
            "Scraper incomplete; no records uploaded. Failed cities: "
            + ", ".join(failed_cities)
        )

    if not rows:
        raise RuntimeError(
            "Scraper returned no permits; refusing empty ingestion"
        )

    rows.sort(key=lambda p: p["signal"], reverse=True)
    log.info("  %s leads ready (%s with coordinates)", len(rows), sum(1 for p in rows if p["lat"]))

    if args.dry_run:
        with open(args.out, "w") as f:
            json.dump(rows, f, ensure_ascii=False)
        log.info("Dry run: wrote %s", args.out)
        return 0

    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_KEY")
    if not url or not key:
        log.error("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set")
        return 1
    upsert(rows, url, key)
    log.info("Done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
