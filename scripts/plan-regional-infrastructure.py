#!/usr/bin/env python3
"""Select a bounded next region; account for already published airports and failures."""
import argparse, csv, json, math, re, time
from pathlib import Path
from collections import defaultdict
from shapely.geometry import shape, box
from shapely.strtree import STRtree
from importlib.machinery import SourceFileLoader
regional=SourceFileLoader("flightops_regional",str(Path(__file__).with_name("prepare-regional-infrastructure.py"))).load_module()
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--region",required=True);p.add_argument("--index",required=True);p.add_argument("--airports",required=True);p.add_argument("--data",required=True);p.add_argument("--output",required=True)
    p.add_argument("--airport",default="")
    a=p.parse_args();root=Path(a.data);packs=root/"packs"
    target=a.airport.strip().upper();target_found=False;target_region=""
    if target and not re.fullmatch(r"(?:[A-Z0-9]{4}|OA-[1-9][0-9]{0,14})",target):raise ValueError("Invalid airport code")
    published={p.stem for p in packs.glob("*.json")}
    total_bytes=sum(p.stat().st_size for p in packs.glob("*.json"))
    attempts_path=root/"region-attempts.json"
    attempts=json.loads(attempts_path.read_text()) if attempts_path.exists() else {}
    selected=""
    total=ready=scheduled=scheduled_ready=0
    features=json.loads(Path(a.index).read_text())["features"]
    regions=[];geoms=[]
    for f in features:
        props=f["properties"];rid=props.get("id","");url=props.get("urls",{}).get("pbf","")
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,100}",rid) or not url.startswith("https://download.geofabrik.de/") or not url.endswith(".osm.pbf"):continue
        g=shape(f["geometry"])
        if not g.is_valid:g=g.buffer(0)
        if g.is_empty:continue
        regions.append(rid);geoms.append(g)
    tree=STRtree(geoms);counts=defaultdict(lambda:[0,0]);deferred=0
    seen=set()
    with open(a.airports,encoding="utf-8-sig",newline="") as file:
        for x in csv.DictReader(file):
            if x["type"] not in ("large_airport","medium_airport","small_airport"):continue
            try: aid=int(x["id"]);lat=float(x["latitude_deg"]);lon=float(x["longitude_deg"])
            except (ValueError,TypeError):continue
            if aid<=0 or aid in seen or not x["ident"] or not x["name"] or not math.isfinite(lat) or not math.isfinite(lon) or abs(lat)>90 or abs(lon)>180:continue
            seen.add(aid);total+=1;is_scheduled=x.get("scheduled_service")=="yes";scheduled+=int(is_scheduled)
            code=next((v for v in (x.get("icao_code"),x.get("ident"),x.get("gps_code")) if v and re.fullmatch(r"[A-Z][A-Z0-9]{3}",v)),None)
            is_target=bool(target and target in ("OA-"+str(aid),code))
            if is_target:target_found=True
            if "OA-"+str(aid) in published or code in published:
                ready+=1;scheduled_ready+=int(is_scheduled);continue
            b=regional.bounds(lat,lon,x["type"])
            if not b:deferred+=1;continue
            s,w,n,e=b;q=box(w,s,e,n)
            if is_target:
                choices=[int(i) for i in tree.query(q) if geoms[int(i)].covers(q) and (a.region=="auto" or regions[int(i)]==a.region)]
                if not choices:raise ValueError("No fully covering region for requested airport")
                target_region=regions[min(choices,key=lambda j:(geoms[j].area,regions[j]))]
            eligible=[int(i) for i in tree.query(q) if geoms[int(i)].covers(q) and attempts.get(regions[int(i)],{}).get("retryAfter",0)<=time.time()]
            if not eligible:deferred+=1;continue
            i=min(eligible,key=lambda j:(geoms[j].area,regions[j]));counts[regions[i]][0]+=1;counts[regions[i]][1]+=int(is_scheduled)
    if target and not target_found:raise ValueError("Requested airport not found in catalog")
    if total_bytes>=600*1024**2: print("Publication budget reached; manual storage review required")
    elif target:selected=target_region
    elif a.region!="auto":
        if a.region not in regions:raise ValueError("Unknown Geofabrik region ID")
        selected=a.region
    elif counts:
        selected=min(counts,key=lambda r:(-counts[r][1],-counts[r][0],r))
    report={"schema":1,"catalogAirports":total,"publishedAirports":ready,"scheduledAirports":scheduled,"publishedScheduled":scheduled_ready,"deferredByCoverageOrCooldown":deferred,"packBytes":total_bytes,"regionsWithCandidates":len(counts),"selectedRegion":selected,"updatedAt":int(time.time())}
    (root/"coverage.json").write_text(json.dumps(report,separators=(",",":")))
    Path(a.output).write_text(selected)
    print(json.dumps(report,indent=2),flush=True)
if __name__=="__main__":main()
