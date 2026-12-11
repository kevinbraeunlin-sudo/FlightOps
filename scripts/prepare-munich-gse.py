#!/usr/bin/env python3
"""Separate Munich GSE candidate sidecar; no aircraft pack is overwritten."""
import argparse, json, subprocess, tempfile
from pathlib import Path
from importlib.machinery import SourceFileLoader
pilot=SourceFileLoader("flightops_pilot",str(Path(__file__).with_name("prepare-infrastructure.py"))).load_module()
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",required=True)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["python3",str(Path(__file__).with_name("prepare-infrastructure.py")),"EDDM","--include-gse","--out",d],check=True)
        raw=json.loads((Path(d)/"EDDM.json").read_text())
        pack={k:raw[k] for k in ("schema","code","bounds","source","license","generatedAt","osm3s","gseElements")}
        dest=Path(args.out)
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(json.dumps(pack,separators=(",",":"),ensure_ascii=False))
if __name__=="__main__":main()
