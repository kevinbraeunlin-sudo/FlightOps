"""Extract exactly one selected airport from a gzip apt.dat; default MMMX."""
import gzip, hashlib, json, pathlib, re, sys
p=pathlib.Path(sys.argv[1])
icao=sys.argv[2].upper() if len(sys.argv)>2 else "MMMX"
if not re.fullmatch(r"[A-Z]{4}",icao): raise ValueError("Invalid ICAO")
digest=hashlib.sha256()
with p.open("rb") as f:
    for chunk in iter(lambda:f.read(1024*1024),b""):
        digest.update(chunk)
headers=[]; block=[]; found=[]; version=None; total=0; ended=False; started=False
def flush():
    if not block: return
    head=block[0].split()
    if len(head)>4 and (head[4]==icao or any(re.fullmatch(rf"\s*1302\s+icao_(?:id|code)\s+{icao}\s*",s) for s in block)):
        found.append(block[:])
with gzip.open(p,"rt",encoding="utf-8-sig",errors="strict") as f:
    for line in f:
        total+=len(line)
        if total>800*1024*1024 or len(line)>1024*1024: raise ValueError("uncompressed source exceeds limit")
        t=line.split()
        if not t: continue
        if ended: raise ValueError("data after EOF")
        if t[0] in ("1","16","17","99") and version is not None:
            flush(); block=[]; started=True
            if t[0]=="99": ended=True
            elif t[0]=="1": block=[line]
        elif block:
            block.append(line)
            if len(block)>150000: raise ValueError("airport block too large")
        elif not started:
            if re.fullmatch(r"\d{3,4}",t[0]) and version is None: version=int(t[0])
            if len(headers)>=100: raise ValueError("unexpected source preamble length")
            headers.append(line.rstrip())
audit={"source":"FlightGear WS3 candidate (X-Plane-derived)","sourceSha256":digest.hexdigest(),"format":version,"complete":ended,"matchingAirports":len(found),"headerMentionsGPL":any("GPL" in s or "General Public License" in s for s in headers)}
pathlib.Path("source-audit.json").write_text(json.dumps(audit,indent=2))
print(json.dumps(audit))
if not ended or len(found)!=1 or version not in (1130,1200): raise ValueError("source incomplete, ambiguous or format not supported")
pathlib.Path(icao+".dat").write_text("\n".join(headers)+"\n\n"+"".join(found[0])+"\n99\n",encoding="utf-8")
pathlib.Path("source-header.txt").write_text("\n".join(headers)+"\n",encoding="utf-8")
