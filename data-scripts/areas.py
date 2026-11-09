import json, collections
geo=json.load(open("fsa_geo.json")); cen=json.load(open("census_raw.json")); pts=json.load(open("unit_points.json"))
cb=json.load(open("city_bounds.json"))
def polys(g): return [g["coordinates"]] if g["type"]=="Polygon" else g["coordinates"]
def pr(x,y,ring):
    ins=False; j=len(ring)-1
    for i in range(len(ring)):
        xi,yi=ring[i][:2]; xj,yj=ring[j][:2]
        if (yi>y)!=(yj>y) and x<(xj-xi)*(y-yi)/((yj-yi) or 1e-12)+xi: ins=not ins
        j=i
    return ins
def pip(x,y,g):
    return any(pr(x,y,p[0]) and not any(pr(x,y,h) for h in p[1:]) for p in polys(g))
bbox={}
for c,(k,g) in geo.items():
    xs=[pt[0] for p in polys(g) for pt in p[0]]; ys=[pt[1] for p in polys(g) for pt in p[0]]
    bbox[c]=(min(xs),max(xs),min(ys),max(ys))
def fsa_of(x,y):
    for c,(a,b_,cc,d) in bbox.items():
        if a<=x<=b_ and cc<=y<=d and pip(x,y,geo[c][1]): return c
    return None
units=collections.Counter()
for x,y,u,city in pts:
    f=fsa_of(x,y)
    if f: units[f]+=u
# municipality of each FSA (GTA)
import requests
b="https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/"
muni_geo={k:v for k,v in cb.items()}
# toronto outline: use wards union via pip on ward set
p=requests.get(b+"package_show",params={"id":"city-wards"},timeout=30).json()["result"]
tw=requests.get([r["url"] for r in p["resources"] if r["name"]=="City Wards Data - 4326.geojson"][0],timeout=60).json()
def muni_of(x,y,region):
    if region!="gta": return {"vancouver":"Vancouver","calgary":"Calgary","edmonton":"Edmonton","winnipeg":"Winnipeg"}[region]
    if any(pip(x,y,f["geometry"]) for f in tw["features"]): return "Toronto"
    for c,g in muni_geo.items():
        if c in ("Vancouver","Calgary","Edmonton","Winnipeg"): continue
        if pip(x,y,g): return c
    return ""
UNIT_CITIES={"Toronto","Calgary","Edmonton","Winnipeg","Oakville","Caledon","Burlington"}
PERMIT_CITIES={"Toronto","Mississauga","Brampton","Caledon","Oakville","Burlington","Calgary","Edmonton","Vancouver","Winnipeg"}
areas={}
for c,(k,g) in geo.items():
    big=max(polys(g),key=lambda p:len(p[0]))[0]
    cx=sum(p[0] for p in big)/len(big); cy=sum(p[1] for p in big)/len(big)
    mu=muni_of(cx,cy,k)
    d=cen.get(c,{})
    g_=lambda key: d.get(key)
    pop=g_("1_1")
    if not pop: continue
    areas[c]={"rg":k,"mu":mu,"pop":int(pop),"dw":int(g_("4_1") or 0),"den":round(g_("6_1") or 0),"k14":g_("9_4"),"k4":g_("10_4"),"s65":g_("24_4"),
      "age":g_("39_1"),"hh":g_("56_1"),"inc":g_("229_1"),"own":g_("1401_4"),"rent":g_("1402_4"),"imm":g_("1515_4"),
      "nu":int(units.get(c,0)) if mu in UNIT_CITIES else None,"pd":mu in PERMIT_CITIES}
print(len(areas), collections.Counter(a["rg"] for a in areas.values()), collections.Counter(a["mu"] for a in areas.values() if a["rg"]=="gta").most_common(30))
json.dump(areas,open("areas.json","w"),separators=(",",":"))
# assign FSA to permits
d=json.load(open("permits_all.json"))
for p_ in d:
    p_["fs"]=fsa_of(p_["lng"],p_["lat"]) if p_["lat"] else None
print("permits with fsa",sum(1 for p_ in d if p_["fs"]),"/",len(d))
json.dump(d,open("permits_all.json","w"))
