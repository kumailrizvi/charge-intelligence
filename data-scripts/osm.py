import requests, json, time, sys
reg=json.load(open("regions2.json"))
AM="restaurant|cafe|fast_food|bar|pub|food_court|ice_cream|pharmacy|dentist|doctors|clinic|hospital|veterinary|bank|fuel|car_wash|car_rental|childcare|kindergarten|school|college|cinema|theatre|nightclub|marketplace|post_office|bureau_de_change|money_transfer"
EPS=["https://overpass.private.coffee/api/interpreter","https://overpass.kumi.systems/api/interpreter","https://maps.mail.ru/osm/tools/overpass/api/interpreter","https://overpass-api.de/api/interpreter"]
def fetch(bb):
    q=f'''[out:json][timeout:240];
( nwr["shop"]({bb}); nwr["amenity"~"^({AM})$"]({bb}); nwr["leisure"="fitness_centre"]({bb}); nwr["office"]({bb}); nwr["craft"]({bb}); nwr["healthcare"]({bb}); nwr["tourism"~"^(hotel|motel)$"]({bb}); );
out center tags qt;'''
    for i in range(8):
        ep=EPS[i%len(EPS)]
        try:
            r=requests.post(ep,data={"data":q},timeout=300,headers={"User-Agent":"chrge-prototype/1.0"})
            if r.status_code==200 and r.text.startswith("{"): return r.json()["elements"]
            print("  ",ep.split('/')[2],r.status_code,flush=True)
        except Exception as e: print("  ",ep.split('/')[2],"err",str(e)[:60],flush=True)
        time.sleep(8)
    raise RuntimeError("all endpoints failed")
for k in sys.argv[1:]:
    r=reg[k]; nx=3 if k=="gta" else 1; ny=2 if k=="gta" else 1
    seen=set(); slim=[]
    for i in range(nx):
        for j in range(ny):
            x0=r["minx"]+(r["maxx"]-r["minx"])*i/nx; x1=r["minx"]+(r["maxx"]-r["minx"])*(i+1)/nx
            y0=r["miny"]+(r["maxy"]-r["miny"])*j/ny; y1=r["miny"]+(r["maxy"]-r["miny"])*(j+1)/ny
            els=fetch(f"{y0},{x0},{y1},{x1}")
            for e in els:
                key=(e["type"],e["id"])
                if key in seen: continue
                seen.add(key)
                lat=e.get("lat") or (e.get("center") or {}).get("lat"); lon=e.get("lon") or (e.get("center") or {}).get("lon")
                if lat is None: continue
                t=e.get("tags",{})
                slim.append([round(lon,5),round(lat,5),{x:t[x] for x in ("shop","amenity","leisure","office","craft","healthcare","tourism","name","brand") if x in t}])
            print(k,i,j,len(els),flush=True); time.sleep(3)
    json.dump(slim,open(f"biz/osm_{k}.json","w")); print(k,"total",len(slim),flush=True)
