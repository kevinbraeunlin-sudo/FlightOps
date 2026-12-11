#!/usr/bin/env python3
"""Build a static airport pack from a regional OSM extract. ODbL 1.0."""
import argparse, json, os, subprocess, tempfile
from pathlib import Path
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

TYPES = {"runway","taxiway","taxilane","apron","gate","parking_position","terminal","hangar"}
CONFIG = {"EDDM": {"source":"https://download.geofabrik.de/europe/germany/bayern/oberbayern/oberbayern-latest.osm.pbf",
                   "bounds":[48.29,11.68,48.42,11.90]},
 "EDDF":{"source":"https://download.geofabrik.de/europe/germany/hessen/hessen-latest.osm.pbf","bounds":[49.96,8.46,50.10,8.68]},
 "KJFK":{"source":"https://download.geofabrik.de/north-america/us/new-york/new-york-latest.osm.pbf","bounds":[40.56,-73.89,40.71,-73.68]},
 "MMMX":{"source":"https://download.geofabrik.de/north-america/mexico/mexico-latest.osm.pbf","bounds":[19.36,-99.15,19.51,-98.99]}}
def gse_candidate(tags):
    return tags.get("highway") == "service" or tags.get("aeroway") in ("service_road","vehicle_parking") or tags.get("parking") == "ground_support_equipment"

def gse_selectors():
    return ["w/highway=service","nw/aeroway=service_road,vehicle_parking","nw/parking=ground_support_equipment"]

def convert(path, include_gse=False):
    nodes, elements, ways = {}, [], []
    for _, e in ET.iterparse(path, events=("end",)):
        if e.tag == "node":
            nid = int(e.attrib["id"])
            p = {"lat":float(e.attrib["lat"]), "lon":float(e.attrib["lon"])}
            nodes[nid] = p
            tags = {t.attrib["k"]:t.attrib["v"] for t in e.findall("tag")}
            if tags.get("aeroway") in TYPES or (include_gse and gse_candidate(tags)):
                elements.append({"type":"node","id":nid,**p,"tags":tags})
            e.clear()
        elif e.tag == "way":
            tags = {t.attrib["k"]:t.attrib["v"] for t in e.findall("tag")}
            if tags.get("aeroway") in TYPES or (include_gse and gse_candidate(tags)):
                ways.append((int(e.attrib["id"]),[int(n.attrib["ref"]) for n in e.findall("nd")],tags))
            e.clear()
        elif e.tag == "relation":
            e.clear()
    for wid, ids, tags in ways:
        if len(ids)<2 or any(n not in nodes for n in ids):
            raise ValueError(f"Incomplete geometry in way {wid}")
        elements.append({"type":"way","id":wid,"nodes":ids,"geometry":[nodes[n] for n in ids],"tags":tags})
    return elements

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("code",choices=CONFIG)
    parser.add_argument("--out",default="public/infrastructure")
    parser.add_argument("--include-gse",action="store_true",help="Collect separate, unreviewed ground vehicle candidates")
    args=parser.parse_args()
    cfg=CONFIG[args.code]; out=Path(args.out); out.mkdir(parents=True,exist_ok=True)
    s,w,n,e=cfg["bounds"]
    with tempfile.TemporaryDirectory() as d:
        src=Path(d)/"region.osm.pbf"; clipped=Path(d)/"airport.osm.pbf"; filtered=Path(d)/"airport.osm"
        print("Downloading regional PBF:",cfg["source"],flush=True)
        # The regional file is ~249 MiB. At the observed 352 KiB/s,
        # the initial transfer alone needs approximately 12 minutes.
        # Avoid restarting a slow but progressing download after five minutes.
        subprocess.run(["curl","--fail","--location","--show-error","--progress-bar",
                        "--connect-timeout","30","--max-time","3600",
                        "--speed-limit","1024","--speed-time","120",
                        "--output",str(src),cfg["source"]],check=True)
        print("Downloaded",src.stat().st_size,"bytes; extracting airport bounds",flush=True)
        ts=subprocess.run(["osmium","fileinfo","-g","header.option.osmosis_replication_timestamp",str(src)],capture_output=True,text=True)
        timestamp=ts.stdout.strip() if ts.returncode==0 else ""
        subprocess.run(["osmium","extract","--strategy","complete_ways","--bbox",f"{w},{s},{e},{n}",str(src),"-o",str(clipped)],check=True)
        print("Regional clipping complete; filtering aeroway objects",flush=True)
        selectors=[f"{kind}/aeroway={','.join(sorted(TYPES))}" for kind in ("n","w")]
        if args.include_gse: selectors += gse_selectors()
        subprocess.run(["osmium","tags-filter",str(clipped),*selectors,"-o",str(filtered)],check=True)
        print("Converting OSM objects and checking node references",flush=True)
        objects=convert(filtered,args.include_gse)
        elements=[x for x in objects if x["tags"].get("aeroway") in TYPES]
        counts={k:sum(x["tags"]["aeroway"]==k for x in elements) for k in TYPES}
        if counts["runway"]<2 or counts["taxiway"]<10 or counts["parking_position"]+counts["gate"]<10:
            raise ValueError(f"Airport extract failed coverage sanity check: {counts}")
        pack={"schema":1,"code":args.code,"bounds":cfg["bounds"],"source":cfg["source"],"license":"ODbL-1.0","generatedAt":datetime.now(timezone.utc).isoformat(),"osm3s":{"timestamp_osm_base":timestamp or None},"elements":elements}
        if args.include_gse:
            pack["gseElements"]=[x for x in objects if gse_candidate(x["tags"])]
        payload=json.dumps(pack,separators=(",",":"),ensure_ascii=False).encode()
        if len(payload)>12*1024*1024: raise ValueError("Airport pack exceeds client limit")
        tmp=out/(args.code+".json.tmp"); tmp.write_bytes(payload); os.replace(tmp,out/(args.code+".json"))
        print(f"Prepared {args.code}: {len(elements)} OSM objects, {len(payload)} bytes",counts)
if __name__=="__main__": main()
