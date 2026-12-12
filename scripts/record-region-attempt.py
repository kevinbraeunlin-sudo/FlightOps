import json,sys,time
from pathlib import Path
root=Path(sys.argv[1]);region=sys.argv[2];status=int(sys.argv[3]);new=int(sys.argv[4])
p=root/"region-attempts.json";data=json.loads(p.read_text()) if p.exists() else {}
if region:
    # Failed or unproductive regions cool down for a week. Successful partial
    # batches remain eligible until all eligible airports have been processed.
    if status or not new:
        reason="source-too-large" if status==75 else "extraction-or-validation-failed" if status else "no-new-packages"
        data[region]={"retryAfter":int(time.time())+7*86400,"status":status,"published":new,"reason":reason}
    else:data.pop(region,None)
p.write_text(json.dumps(data,separators=(",",":")))
