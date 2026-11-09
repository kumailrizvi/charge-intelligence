#!/usr/bin/env python3
"""Normalize CanadaBuys CSV into CHRGE-compatible tender records."""

import argparse
import csv
import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

CATEGORY_MAP = {
    "SRV": "Services",
    "GD": "Goods",
    "CNST": "Construction",
}

def value(row, key):
    return (row.get(key) or "").strip()

def date(value_str, with_time=False):
    if not value_str:
        return ""
    try:
        dt = datetime.fromisoformat(value_str)
    except ValueError:
        raise ValueError(f"Unexpected date: {value_str!r}")
    return (
        dt.isoformat(timespec="minutes")
        if with_time else dt.date().isoformat()
    )

def multi(value_str):
    return list(dict.fromkeys(
        item.strip().lstrip("*").strip()
        for item in re.split(r"[\n\r]+", value_str)
        if item.strip().lstrip("*").strip()
    ))

def categories(value_str):
    codes = [
        x.strip()
        for x in re.split(r"[\n\r*]+", value_str)
        if x.strip()
    ]
    result = []
    for code in codes:
        if code == "SRVTGD":
            names = ("Services", "Goods")
        else:
            names = (CATEGORY_MAP.get(code, code),)
        for name in names:
            if name not in result:
                result.append(name)
    return result or ["Other"]

def links(value_str):
    return list(dict.fromkeys(
        part.strip()
        for part in re.split(r"[,\n\r]+", value_str)
        if urlparse(part.strip()).scheme in ("http", "https")
        and urlparse(part.strip()).netloc
    ))

def normalize(row):
    ref = value(
        row, "referenceNumber-numeroReference"
    )
    title = value(row, "title-titre-eng")
    url = value(row, "noticeURL-URLavis-eng")

    if not ref or not title:
        raise ValueError(
            f"Missing required field: {ref or 'unknown'}"
        )

    return {
        "id": ref,
        "t": title,
        "s": value(
            row, "solicitationNumber-numeroSollicitation"
        ),
        "p": date(value(
            row, "publicationDate-datePublication"
        )),
        "c": date(value(
            row, "tenderClosingDate-appelOffresDateCloture"
        ), True),
        "b": value(
            row, "contractingEntityName-nomEntitContractante-eng"
        ),
        "cat": categories(value(
            row, "procurementCategory-categorieApprovisionnement"
        )),
        "r": multi(value(
            row, "regionsOfOpportunity-regionAppelOffres-eng"
        )),
        "n": value(row, "noticeType-avisType-eng"),
        "m": value(
            row, "procurementMethod-methodeApprovisionnement-eng"
        ),
        "u": value(row, "unspscDescription-eng"),
        "d": value(
            row, "tenderDescription-descriptionAppelOffres-eng"
        ),
        "url": url,
        "url_missing": not bool(url),
        "a": links(value(
            row, "attachment-piecesJointes-eng"
        )),
        "amendment": value(
            row, "amendmentNumber-numeroModification"
        ),
        "amended_at": date(value(
            row, "amendmentDate-dateModification"
        )),
        "status": value(
            row, "tenderStatus-appelOffresStatut-eng"
        ),
        "delivery_regions": multi(value(
            row, "regionsOfDelivery-regionsLivraison-eng"
        )),
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    src = Path(args.input).expanduser().resolve()
    dest = Path(args.out).expanduser().resolve()

    if not src.is_file():
        raise SystemExit("STOP: Source CSV not found")
    if dest.exists():
        raise SystemExit(
            "STOP: Output already exists; refusing overwrite"
        )

    with src.open(
        encoding="utf-8-sig", newline=""
    ) as f:
        reader = csv.DictReader(f)
        rows = [normalize(row) for row in reader]

    if not rows:
        raise SystemExit("STOP: No tenders")

    ids = [row["id"] for row in rows]
    if len(ids) != len(set(ids)):
        raise SystemExit("STOP: Duplicate tender IDs")

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(
        rows, ensure_ascii=False, indent=2
    ))

    print("PASS: Normalized tenders:", len(rows))
    print("PASS: Unique IDs:", len(set(ids)))
    print("Tenders with amendments:", sum(
        bool(t["amendment"]) and t["amendment"] != "000"
        for t in rows
    ))
    print("Tenders with attachments:", sum(
        bool(t["a"]) for t in rows
    ))
    print("Categories:", dict(Counter(
        category
        for t in rows for category in t["cat"]
    )))
    print("Output:", dest)
    print("PASS: No Supabase writes or GitHub operations")

if __name__ == "__main__":
    main()
