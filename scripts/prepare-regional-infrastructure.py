#!/usr/bin/env python3
"""Build a bounded regional batch from one Geofabrik extract; ODbL 1.0.
Requires shapely and osmium-tool. Never asserts missing OSM objects exist.
"""
import argparse, csv, json, math, os, re, subprocess, tempfile, shutil
from pathlib import Path
from datetime import datetime, timezone
from collections import defaultdict
from shapely.geometry import shape, box
from shapely.prepared import prep
from importlib.machinery import SourceFileLoader
pilot=SourceFileLoader("flightops_pilot",str(Path(__file__).with_name("prepare-infrastructure.py"))).load_module()
policy=SourceFileLoader("flightops_source_policy",str(Path(__file__).with_name("regional-source-policy.py"))).load_module()
TYPES=pilot.TYPES
def bounds(lat,lon,kind):
    r={"large_airport":6000,"medium_airport":4000,"small_airport":2000}[kind]
    d=r/110574
    south,north=max(-90,lat-d),min(90,lat+d)
    extreme=max(abs(south),abs(north))
    dl=180 if extreme>=90 else min(180,r/(111320*math.cos(math.radians(extreme))))
    if lon-dl < -180 or lon+dl > 180: return None
    return (south,lon-dl,north,lon+dl)
def cells(b):
    s,w,n,e=b
    for x in range(math.floor(w*4),math.floor(e*4)+1):
        for y in range(math.floor(s*4),math.floor(n*4)+1): yield (x,y)
def overlap(a,b):
    return a[0]<=b[2] and a[2]>=b[0] and a[1]<=b[3] and a[3]>=b[1]
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--region",required=True);p.add_argument("--index",required=True);p.add_argument("--airports",required=True);p.add_argument("--out",required=True);p.add_argument("--existing",required=True);p.add_argument("--limit",type=int,default=200)
    p.add_argument("--airport",default="")
    p.add_argument("--repair",action="store_true")
    p.add_argument("--include-gse",action="store_true",help="Collect unreviewed GSE candidates in separate data; opt-in only")
    p.add_argument("--source-cap-gib",type=int,choices=[2],default=2)
    p.add_argument("--scope",choices=["scheduled"],default="scheduled")
    args=p.parse_args()
    target=args.airport.strip().upper()
    if args.repair and not target:raise ValueError("Repair requires an explicit airport")
    if target and not re.fullmatch(r"(?:[A-Z0-9]{4}|OA-[1-9][0-9]{0,14})",target):raise ValueError("Invalid airport code")
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,100}",args.region) or not 1<=args.limit<=500: raise ValueError("Invalid region or batch size")
    features=json.loads(Path(args.index).read_text())["features"]
    matches=[f for f in features if f["properties"]["id"]==args.region]
    if len(matches)!=1: raise ValueError("Choose exact Geofabrik region ID")
    region=matches[0];source=region["properties"]["urls"]["pbf"]
    if not source.startswith("https://download.geofabrik.de/") or not source.endswith(".osm.pbf"): raise ValueError("Unexpected data source")
    geom=shape(region["geometry"])
    if not geom.is_valid: geom=geom.buffer(0)
    covered=prep(geom)
    out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
    existing=Path(args.existing);candidates=[];border=0;total=0
    with open(args.airports,encoding="utf-8-sig",newline="") as file:
        for a in csv.DictReader(file):
            if a["type"] not in ("large_airport","medium_airport","small_airport") or a.get("scheduled_service")!="yes": continue
            try: aid=int(a["id"]);lat=float(a["latitude_deg"]);lon=float(a["longitude_deg"])
            except (ValueError,TypeError): continue
            if aid<=0 or not math.isfinite(lat) or not math.isfinite(lon) or abs(lat)>90 or abs(lon)>180: continue
            b=bounds(lat,lon,a["type"])
            if not b: continue
            s,w,n,e=b
            if not geom.intersects(box(w,s,e,n)): continue
            if not covered.covers(box(w,s,e,n)): border+=1;continue
            total+=1
            key="OA-"+str(aid)
            legacy=next((x for x in (a.get("icao_code"),a.get("ident"),a.get("gps_code")) if x and re.fullmatch(r"[A-Z][A-Z0-9]{3}",x)),None)
            if not args.repair and ((existing/(key+".json")).is_file() or (legacy and (existing/(legacy+".json")).is_file())): continue
            if target and target not in (key,legacy):continue
            candidates.append((a,b,key,aid))
    candidates.sort(key=lambda t:({"large_airport":0,"medium_airport":1,"small_airport":2}[t[0]["type"]],t[0].get("scheduled_service")!="yes",t[3]))
    chosen=candidates[:args.limit]
    print(f"{args.region}: {total} fully covered catalog airports, {len(candidates)} missing, {len(chosen)} selected, {border} boundary intersections deferred",flush=True)
    if not chosen:return
    # Guard large source files before attempting the regional import.
    probe=subprocess.run(["curl","--fail","--silent","--show-error","--location","--head","--connect-timeout","10","--max-time","30","--retry","3","--retry-max-time","150",source],capture_output=True,text=True)
    if probe.returncode:
        print(f"Source probe failed for {args.region}: {probe.stderr.strip()}",flush=True)
        if policy.source_failure(probe.returncode)==policy.SOURCE_TEMPORARILY_UNAVAILABLE:
            raise SystemExit(policy.SOURCE_TEMPORARILY_UNAVAILABLE)
        probe.check_returncode()
    size=policy.final_content_length(probe.stdout)
    cap=args.source_cap_gib*1024**3
    if policy.exceeds_cap(size,cap):
        print(f"Deferred {args.region}: source {size} bytes exceeds configured {cap} byte limit",flush=True)
        raise SystemExit(policy.SOURCE_TOO_LARGE)
    if shutil.disk_usage(tempfile.gettempdir()).free < (size if size is not None else cap)+2*1024**3:raise ValueError("Insufficient free space for bounded extraction")
    with tempfile.TemporaryDirectory() as d:
        src=Path(d)/"region.osm.pbf";filtered=Path(d)/"aeroways.osm"
        download=subprocess.run(["curl","--fail","--location","--show-error","--progress-bar","--connect-timeout","30","--max-time","3600","--max-filesize",str(cap),"--speed-limit","1024","--speed-time","120","--retry","2","--retry-max-time","180","--output",str(src),source])
        if policy.download_status(download.returncode)==policy.SOURCE_TOO_LARGE and download.returncode==policy.CURL_MAX_FILESIZE:
            print(f"Deferred {args.region}: download exceeded configured {cap} byte limit",flush=True)
            raise SystemExit(policy.SOURCE_TOO_LARGE)
        if policy.source_failure(download.returncode)==policy.SOURCE_TEMPORARILY_UNAVAILABLE:
            print(f"Deferred {args.region}: transient source transfer failure ({download.returncode})",flush=True)
            raise SystemExit(policy.SOURCE_TEMPORARILY_UNAVAILABLE)
        download.check_returncode()
        if policy.exceeds_cap(src.stat().st_size,cap):
            print(f"Deferred {args.region}: downloaded file exceeds configured {cap} byte limit",flush=True)
            raise SystemExit(policy.SOURCE_TOO_LARGE)
        ts=subprocess.run(["osmium","fileinfo","-g","header.option.osmosis_replication_timestamp",str(src)],capture_output=True,text=True)
        stamp=ts.stdout.strip() if ts.returncode==0 else ""
        selectors=[f"{k}/aeroway={','.join(sorted(TYPES))}" for k in ("n","w")]
        if args.include_gse: selectors += pilot.gse_selectors()
        subprocess.run(["osmium","tags-filter",str(src),*selectors,"-o",str(filtered)],check=True)
        objects=pilot.convert(filtered,args.include_gse)
    grid=defaultdict(list)
    for i,(_,b,_,_) in enumerate(chosen):
        for cell in cells(b):grid[cell].append(i)
    assigned=[[] for _ in chosen]
    for obj in objects:
        pts=[obj] if obj["type"]=="node" else obj["geometry"]
        lats=[p["lat"] for p in pts];lons=[p["lon"] for p in pts]
        ob=(min(lats),min(lons),max(lats),max(lons))
        if ob[3]-ob[1]>180:continue
        indexes={i for cell in cells(ob) for i in grid.get(cell,())}
        for i in indexes:
            if overlap(ob,chosen[i][1]):assigned[i].append(obj)
    for (a,b,key,aid),items in zip(chosen,assigned):
        # Slight outward rounding prevents loss of precision in the client bounds comparison.
        s,w,n,e=b
        pack={"schema":1,"code":key,"airportId":aid,"coverage":"regional-bbox","bounds":[s-1e-8,w-1e-8,n+1e-8,e+1e-8],"source":source,"license":"ODbL-1.0","generatedAt":datetime.now(timezone.utc).isoformat(),"osm3s":{"timestamp_osm_base":stamp or None},"elements":[x for x in items if x["tags"].get("aeroway") in TYPES]}
        if args.include_gse:
            pack["gseElements"]=[x for x in items if pilot.gse_candidate(x["tags"])]
        payload=json.dumps(pack,separators=(",",":"),ensure_ascii=False).encode()
        if len(payload)>12*1024*1024 or len(items)>18000:
            print("Deferred oversized",key,flush=True);continue
        tmp=out/(key+".json.tmp");tmp.write_bytes(payload);os.replace(tmp,out/(key+".json"))
        print(key,a["ident"],len(items),"mapped objects",len(payload),"bytes",flush=True)
if __name__=="__main__":main()
