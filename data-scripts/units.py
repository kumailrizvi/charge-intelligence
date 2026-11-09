import requests, json, time, sys
from datetime import date, timedelta
sys.path.insert(0,"/home/claude/opint/opint-main")
import scraper as S
s=S.session(); since=(date.today()-timedelta(days=365)).isoformat()
pts=[]  # (lng, lat, units, city)
# Toronto
rid=S.datastore_resource(s,S.PERMITS_PACKAGE); recs=[]; off=0
while True:
    r=S.ckan(s,"datastore_search",{"resource_id":rid,"limit":10000,"offset":off,"sort":"APPLICATION_DATE desc","fields":"APPLICATION_DATE,DWELLING_UNITS_CREATED,DWELLING_UNITS_LOST,GEO_ID,STATUS"})["records"]
    if not r: break
    recs+=r; off+=10000
    if min((x.get("APPLICATION_DATE") or "9") for x in r)<since: break
tor=[x for x in recs if (x.get("APPLICATION_DATE") or "")>=since and float(x.get("DWELLING_UNITS_CREATED") or 0)-float(x.get("DWELLING_UNITS_LOST") or 0)>0 and "refus" not in (x.get("STATUS") or "").lower()]
geo=S.geocode(s,[x["GEO_ID"] for x in tor])
for x in tor:
    g=geo.get(str(x["GEO_ID"]).strip())
    if g: pts.append((g["lng"],g["lat"],float(x["DWELLING_UNITS_CREATED"])-float(x.get("DWELLING_UNITS_LOST") or 0),"Toronto"))
print("Toronto",len(tor))
def soc(url,where):
    return S.socrata_all(s,url,where,":id")
for r in soc("https://data.calgary.ca/resource/c2es-76ed.json",f"applieddate >= '{since}' AND housingunits > 0"):
    if r.get("latitude"): pts.append((float(r["longitude"]),float(r["latitude"]),float(r["housingunits"]),"Calgary"))
for r in soc("https://data.edmonton.ca/resource/24uj-dj8v.json",f"issue_date >= '{since}' AND units_added > 0"):
    if r.get("latitude"): pts.append((float(r["longitude"]),float(r["latitude"]),float(r["units_added"]),"Edmonton"))
for r in soc("https://data.winnipeg.ca/resource/it4w-cpf4.json",f"issue_date >= '{since}' AND dwelling_units_created > 0"):
    loc=r.get("location") or {}
    if loc.get("latitude"): pts.append((float(loc["longitude"]),float(loc["latitude"]),float(r["dwelling_units_created"])-float(r.get("dwelling_units_lost") or 0),"Winnipeg"))
for city,url,field,order,page in [("Oakville","https://services5.arcgis.com/QJebCdoMf4PF8fJP/arcgis/rest/services/Building_Permits/FeatureServer/0","Dwelling_Units_Created","OBJECTID_1",2000),
    ("Caledon","https://utility.arcgis.com/usrsvcs/servers/51b993780db441b083808ed0bd59a554/rest/services/AGOL/MiscLayers/MapServer/0","UNITSCREATED","OBJECTID",1000),
    ("Burlington","https://mapping.burlington.ca/arcgisweb/rest/services/COB/Permits/MapServer/1","RESUNITS","OBJECTID",2000)]:
    try:
        fs=S.arcgis_all(s,url,f"INDATE >= DATE '{since}' AND {field} > 0",fields=field,page=page,order=order)
        for f in fs:
            g=f.get("geometry") or {}
            if g.get("x"): pts.append((g["x"],g["y"],float(f["attributes"][field] or 0),city))
    except Exception as e: print(city,"ERR",e)
import collections; print(collections.Counter(p[3] for p in pts)); print({c:sum(p[2] for p in pts if p[3]==c) for c in set(p[3] for p in pts)})
json.dump(pts,open("unit_points.json","w"))
