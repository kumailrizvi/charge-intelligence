import json, re, collections, statistics
geo = json.load(open("fsa_geo.json")); areas = json.load(open("areas.json"))

def polys(g): return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
def pr(x, y, ring):
    ins = False; j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][:2]; xj, yj = ring[j][:2]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi: ins = not ins
        j = i
    return ins
bbox = {}
for c, (k, g) in geo.items():
    pts = [p for pl in polys(g) for p in pl[0]]
    bbox[c] = (min(p[0] for p in pts), max(p[0] for p in pts), min(p[1] for p in pts), max(p[1] for p in pts))
def fsa_of(x, y):
    for c, (a, b, cc, d) in bbox.items():
        if a <= x <= b and cc <= y <= d and any(pr(x, y, p[0]) and not any(pr(x, y, hh) for hh in p[1:]) for p in polys(geo[c][1])):
            return c

counts = collections.defaultdict(collections.Counter); src = {}
TOR = {"EATING OR DRINKING ESTABLISHMENT": "Restaurants and bars", "EXPANDED EATING/DRINKING ESTABLISHMENT": "Restaurants and bars",
 "TAKE-OUT OR RETAIL FOOD ESTABLISHMENT": "Take-out and food shops", "PERSONAL SERVICES SETTINGS": "Salons and personal care", "HOLISTIC CENTRE": "Salons and personal care",
 "PUBLIC GARAGE": "Auto repair and garages", "LAUNDRY PREMISES": "Laundromats and dry cleaners", "SECOND HAND SHOP": "Second-hand and pawn", "PAWN SHOP": "Second-hand and pawn", "PRECIOUS METAL SHOP": "Second-hand and pawn",
 "VAPOUR PRODUCT RETAILER": "Vape and tobacco", "AMUSEMENT ESTABLISHMENT": "Entertainment venues", "ENTERTAINMENT PLACE OF ASSEMBLY": "Entertainment venues", "EXPANDED ENTERTAINMENT PLACE OF ASSEMBLY": "Entertainment venues",
 "BUILDING RENOVATOR": "Contractors and trades", "MASTER PLUMBER": "Contractors and trades", "PLUMBING CONTRACTOR": "Contractors and trades", "MASTER HEATING INSTALLER": "Contractors and trades", "HEATING CONTRACTOR": "Contractors and trades",
 "PLUMBING & HEATING CONTRACTOR": "Contractors and trades", "DRAIN LAYER": "Contractors and trades", "DRAIN CONTRACTOR": "Contractors and trades", "DRIVEWAY PAVING CONTRACTOR": "Contractors and trades", "PAYDAY LOAN": "Payday lenders"}
for x in json.load(open("biz/tor.json")):
    g = TOR.get(x["Category"]); pc = (x.get("Licence Address Line 3") or "").strip().upper()
    if g and re.match(r"^M\d[A-Z]", pc) and pc[:3] in areas:
        counts[pc[:3]][g] += 1; src[pc[:3]] = "tor"

CAL = [("CHILD CARE", "Childcare"), ("FITNESS", "Gyms and fitness"), ("LIQUOR STORE", "Liquor and cannabis"), ("CANNABIS", "Liquor and cannabis"),
       ("FOOD SERVICE", "Restaurants and food"), ("ALCOHOL BEVERAGE", "Restaurants and food"), ("MASSAGE", "Salons and personal care"), ("PERSONAL SERVICE", "Salons and personal care"),
       ("MOTOR VEHICLE", "Auto"), ("AUTO BODY", "Auto"), ("RETAIL DEALER", "Retail shops"), ("SECONDHAND", "Retail shops"), ("HOTEL", "Hotels"), ("SCHOOL", "Schools and training"),
       ("CONTRACTOR", "Contractors and trades"), ("MANUFACTURER", "Industrial and wholesale"), ("WHOLESALER", "Industrial and wholesale"), ("WAREHOUS", "Industrial and wholesale")]
def cal_group(t):
    t = t.upper()
    for pat, g in CAL:
        if pat in t: return g
for x in json.load(open("biz/cal.json")):
    g = cal_group(x.get("licencetypes") or ""); pt = (x.get("point") or {}).get("coordinates")
    if g and pt:
        f = fsa_of(pt[0], pt[1])
        if f: counts[f][g] += 1; src[f] = "cal"

VAN = {"Restaurant": "Restaurants and food", "Limited Service Food Establishment": "Restaurants and food", "Retail Dealer": "Retail shops", "Retail Dealer - Food": "Food stores",
 "Beauty Services": "Salons and personal care", "Personal Services": "Salons and personal care", "Health Care Professionals and Services": "Health and wellness", "Health Care Facility": "Health and wellness",
 "Fitness Centre": "Gyms and fitness", "Sport and Fitness Instruction": "Gyms and fitness", "General Contractor": "Contractors and trades", "Trade Contractor": "Contractors and trades", "Building Repair and Maintenance": "Contractors and trades",
 "Consulting and Management Services": "Offices and professional", "Legal Services": "Offices and professional", "Financial Services": "Offices and professional", "Real Estate Services": "Offices and professional",
 "Information Communication Technology": "Offices and professional", "Architectural and Engineering Services": "Offices and professional", "Business Support Services": "Offices and professional", "Insurance Services": "Offices and professional",
 "Design Services": "Offices and professional", "Marketing Public Relations Advertising and Event Promotion Services": "Offices and professional", "Vehicle Repair Detailing and Washing Services": "Auto",
 "Animal Services": "Pet services", "Wholesale Dealer - Non-Food": "Industrial and wholesale", "Non-Food Manufacturer Assembler and Processor": "Industrial and wholesale",
 "Food Manufacturer Assembler and Processor": "Industrial and wholesale", "Arts and Creative Instruction": "Classes and studios"}
for x in json.load(open("biz/van.json")):
    g = VAN.get(x.get("businesstype")); gp = x.get("geo_point_2d")
    if g and gp:
        f = fsa_of(gp["lon"], gp["lat"])
        if f: counts[f][g] += 1; src[f] = "van"

print(len(counts), collections.Counter(src.values()))
out = {c: {"src": src[c], "n": dict(cnt)} for c, cnt in counts.items()}
med = {}
for s in set(src.values()):
    cs = [c for c, o in out.items() if o["src"] == s and areas[c]["pop"] >= 5000]
    groups = set(g for c in cs for g in out[c]["n"])
    for g in groups:
        vals = [out[c]["n"].get(g, 0) / areas[c]["pop"] * 1000 for c in cs]
        med[f"{s}|{g}"] = round(statistics.median(vals), 3)
json.dump({"areas": out, "med": med}, open("bizarea.json", "w"), separators=(",", ":"))
print(out.get("M5V")); print({k: v for k, v in med.items() if k.startswith("tor")})
