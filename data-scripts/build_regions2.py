import requests, json, math, sys
sys.setrecursionlimit(20000)
cb=json.load(open("city_bounds.json"))
b="https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/"
p=requests.get(b+"package_show",params={"id":"city-wards"},timeout=30).json()["result"]
tw=requests.get([r["url"] for r in p["resources"] if r["name"]=="City Wards Data - 4326.geojson"][0],timeout=60).json()
def polys(g):
    return [g["coordinates"]] if g["type"]=="Polygon" else g["coordinates"]
def rings(g): return [r for poly in polys(g) for r in poly]
def pip_ring(x,y,ring):
    ins=False; n=len(ring); j=n-1
    for i in range(n):
        xi,yi=ring[i][:2]; xj,yj=ring[j][:2]
        if (yi>y)!=(yj>y) and x < (xj-xi)*(y-yi)/((yj-yi) or 1e-12)+xi: ins=not ins
        j=i
    return ins
def pip(x,y,g):
    for poly in polys(g):
        if pip_ring(x,y,poly[0]) and not any(pip_ring(x,y,h) for h in poly[1:]): return True
    return False
def rdp(pts,eps):
    if len(pts)<3: return pts
    (x1,y1),(x2,y2)=pts[0],pts[-1]; dx,dy=x2-x1,y2-y1; L=math.hypot(dx,dy); dmax,idx=0,0
    for i in range(1,len(pts)-1):
        x,y=pts[i]; d=abs(dy*x-dx*y+x2*y1-y2*x1)/L if L>0 else math.hypot(x-x1,y-y1)
        if d>dmax: dmax,idx=d,i
    if dmax>eps: return rdp(pts[:idx+1],eps)[:-1]+rdp(pts[idx:],eps)
    return [pts[0],pts[-1]]
DATA_GTA=["Mississauga","Brampton","Caledon","Oakville","Burlington"]
NODATA_GTA=["Milton","Halton Hills","Vaughan","Markham","Richmond Hill","Aurora","Newmarket","King","Whitchurch-Stouffville","East Gwillimbury","Georgina","Pickering","Ajax","Whitby","Oshawa","Clarington","Uxbridge","Scugog","Brock"]
REG={
 "gta":{"name":"Greater Toronto","cities":["Toronto"]+DATA_GTA,"shapes":[("ward",f["properties"]["AREA_NAME"],"Toronto",f["geometry"]) for f in tw["features"]]+[("city",c,c,cb[c]) for c in DATA_GTA]+[("nodata",c,c,cb[c]) for c in NODATA_GTA]},
 "vancouver":{"name":"Vancouver","cities":["Vancouver"],"shapes":[("city","Vancouver","Vancouver",cb["Vancouver"])]},
 "calgary":{"name":"Calgary","cities":["Calgary"],"shapes":[("city","Calgary","Calgary",cb["Calgary"])]},
 "edmonton":{"name":"Edmonton","cities":["Edmonton"],"shapes":[("city","Edmonton","Edmonton",cb["Edmonton"])]},
 "winnipeg":{"name":"Winnipeg","cities":["Winnipeg"],"shapes":[("city","Winnipeg","Winnipeg",cb["Winnipeg"])]},
}
FSA_URL="https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Cartographic_boundary_files/MapServer/14/query"
out={}; fsa_geo={}
for k,r in REG.items():
    xs=[];ys=[]
    for _,_,_,g in r["shapes"]:
        for ring in rings(g):
            for x,y in ring: xs.append(x); ys.append(y)
    minx,maxx,miny,maxy=min(xs),max(xs),min(ys),max(ys)
    W=1000; H=round(W*(maxy-miny)/((maxx-minx)*math.cos(math.radians((miny+maxy)/2))))
    pr=lambda x,y:((x-minx)/(maxx-minx)*W,(maxy-y)/(maxy-miny)*H)
    def path(g,eps):
        d=""
        for ring in rings(g):
            pts=[pr(x,y) for x,y in ring]; h=len(pts)//2
            s=rdp(pts[:h+1],eps)[:-1]+rdp(pts[h:],eps)
            if len(s)>=4: d+="M"+"L".join(f"{x:.1f},{y:.1f}" for x,y in s)+"Z"
        return d
    shapes=[{"k":kind,"n":n,"ct":ct,"d":path(g,0.6)} for kind,n,ct,g in r["shapes"]]
    # FSAs
    q=requests.get(FSA_URL,params={"geometry":f"{minx},{miny},{maxx},{maxy}","geometryType":"esriGeometryEnvelope","inSR":4326,"spatialRel":"esriSpatialRelIntersects","outFields":"CFSAUID,LANDAREA","outSR":4326,"maxAllowableOffset":0.0006,"f":"geojson"},timeout=120).json()
    fsas=[]
    for f in q["features"]:
        g=f["geometry"]
        if not g: continue
        # representative point: average of outer ring of largest polygon
        big=max(polys(g),key=lambda p:len(p[0]))[0]
        cx=sum(p[0] for p in big)/len(big); cy=sum(p[1] for p in big)/len(big)
        if not any(pip(cx,cy,gg) for _,_,_,gg in r["shapes"]): continue
        code=f["properties"]["CFSAUID"]; fsa_geo[code]=(k,g)
        x,y=pr(cx,cy)
        fsas.append({"n":code,"d":path(g,0.5),"cx":round(x,1),"cy":round(y,1),"km2":round(f["properties"]["LANDAREA"] or 0,2)})
    out[k]={"name":r["name"],"cities":r["cities"],"nodata":[c for kk,c,_,_ in r["shapes"] if kk=="nodata"],"minx":minx,"maxx":maxx,"miny":miny,"maxy":maxy,"W":W,"H":H,"shapes":shapes,"fsas":fsas}
    print(k,W,H,len(shapes),"fsas",len(fsas))
json.dump(out,open("regions2.json","w"),separators=(",",":"))
json.dump({c:[k,g] for c,(k,g) in fsa_geo.items()},open("fsa_geo.json","w"))
print(len(json.dumps(out,separators=(",",":"))))
