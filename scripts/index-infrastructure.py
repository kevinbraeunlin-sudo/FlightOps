import json, sys, os, re
from pathlib import Path
root=Path(sys.argv[1])
airports=[]
for p in sorted((root/"packs").glob("*.json")):
    raw=json.loads(p.read_text(encoding="utf-8"))
    if not re.fullmatch(r"(?:[A-Z][A-Z0-9]{3}|OA-[1-9][0-9]{0,14})",p.stem) or raw.get("code")!=p.stem or raw.get("schema")!=1 or raw.get("license")!="ODbL-1.0":
        raise ValueError(f"Invalid airport package {p}")
    if p.stem.startswith("OA-") and (raw.get("airportId")!=int(p.stem[3:]) or raw.get("coverage")!="regional-bbox"): raise ValueError(f"Invalid regional package {p}")
    size=p.stat().st_size
    if not 0<size<=12*1024*1024: raise ValueError(f"Invalid size {p}")
    airports.append({"code":p.stem,"bytes":size,"mappedObjects":len(raw.get("elements",[])),"runwayObjects":sum(1 for x in raw.get("elements",[]) if x.get("tags",{}).get("aeroway")=="runway"),"parkingObjects":sum(1 for x in raw.get("elements",[]) if x.get("tags",{}).get("aeroway")=="parking_position"),"taxiObjects":sum(1 for x in raw.get("elements",[]) if x.get("tags",{}).get("aeroway") in ("taxiway","taxilane")),"generatedAt":raw.get("generatedAt"),"osmTimestamp":raw.get("osm3s",{}).get("timestamp_osm_base")})
tmp=root/"index.json.tmp"
tmp.write_text(json.dumps({"schema":1,"airports":airports},separators=(",",":")),encoding="utf-8")
os.replace(tmp,root/"index.json")
