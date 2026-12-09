#!/usr/bin/env python3
"""Remove only unambiguously non-scheduled airport packs from the data branch.
Never remove unknown/ambiguous identities, never rewrite git history.
"""
import argparse, csv, json, math, re, time
from pathlib import Path
from collections import defaultdict

TYPES={"large_airport","medium_airport","small_airport"}
CODE=re.compile(r"[A-Z][A-Z0-9]{3}")
def catalogue(rows):
    by_id=defaultdict(list); by_code=defaultdict(set)
    for row in rows:
        try:
            aid=int(row["id"]); lat=float(row["latitude_deg"]); lon=float(row["longitude_deg"])
        except (ValueError,TypeError,KeyError):continue
        if aid<=0 or not math.isfinite(lat) or not math.isfinite(lon) or abs(lat)>90 or abs(lon)>180:continue
        if not row.get("ident") or not row.get("name"):continue
        by_id[aid].append(row)
        for key in ("icao_code","ident","gps_code"):
            code=row.get(key,"")
            if CODE.fullmatch(code):by_code[code].add(aid)
    return by_id,by_code

def classification(key,by_id,by_code):
    if re.fullmatch(r"OA-[1-9][0-9]{0,14}",key): ids={int(key[3:])}
    elif CODE.fullmatch(key):ids=by_code.get(key,set())
    else:return "unknown"
    if len(ids)!=1:return "unknown"
    rows=by_id.get(next(iter(ids)),[])
    if len(rows)!=1:return "unknown"
    row=rows[0]
    if row.get("scheduled_service")=="yes":return "scheduled"
    if row.get("scheduled_service")=="no":return "non-scheduled"
    return "unknown"

def main():
    p=argparse.ArgumentParser();p.add_argument("catalog");p.add_argument("data");p.add_argument("--apply",action="store_true");a=p.parse_args()
    with open(a.catalog,encoding="utf-8-sig",newline="") as fp:
        reader=csv.DictReader(fp)
        required={"id","ident","name","type","latitude_deg","longitude_deg","scheduled_service"}
        if not required.issubset(reader.fieldnames or []):raise ValueError("Invalid catalogue header")
        by_id,by_code=catalogue(reader)
    # Fail closed on partial downloads or unexpected catalogue schema.
    total=sum(len(v)==1 and v[0]["type"] in TYPES for v in by_id.values())
    scheduled=sum(len(v)==1 and v[0]["type"] in TYPES and v[0].get("scheduled_service")=="yes" for v in by_id.values())
    if total<40000 or scheduled<3000:raise ValueError("Catalogue sanity check failed; no removal")
    root=Path(a.data);packs=root/"packs"
    if not packs.is_dir():raise ValueError("Missing packs directory")
    removed=[];unknown=[];kept=0;bytes_removed=0
    for file in sorted(packs.glob("*.json")):
        kind=classification(file.stem,by_id,by_code)
        if kind=="unknown":unknown.append(file.stem);continue
        if kind=="scheduled":kept+=1;continue
        # Independently confirm payload identity before deleting.
        raw=json.loads(file.read_text(encoding="utf-8"))
        if raw.get("code")!=file.stem or raw.get("schema")!=1 or file.stem.startswith("OA-") and raw.get("airportId")!=int(file.stem[3:]):
            unknown.append(file.stem);continue
        bytes_removed+=file.stat().st_size;removed.append(file.stem)
        if a.apply:file.unlink()
    report={"schema":1,"scope":"scheduled","catalogAirports":total,"scheduledAirports":scheduled,"keptScheduledPacks":kept,"removedNonScheduledPacks":len(removed),"removedBytes":bytes_removed,"unknownKeys":unknown,"removedKeys":removed,"applied":a.apply,"updatedAt":int(time.time())}
    if a.apply:
        # Keep previous successful cleanup details across later no-op runs.
        path=root/"prune-report.json"
        if removed or not path.exists():path.write_text(json.dumps(report,separators=(",",":")),encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k!="removedKeys"},indent=2))
if __name__=="__main__":main()
