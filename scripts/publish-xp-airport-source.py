"""Build a static, per-airport source mirror from a verified FGData release.
Only scheduled land airports in the generated catalogue are selected.
No movement checks or operational admission happen on the publishing server.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile

ICAO = re.compile(r"[A-Z][A-Z0-9]{3}\Z")
MAX_SOURCE = 800 * 1024 * 1024
MAX_PACK = 12 * 1024 * 1024
MAX_MIRROR = 650 * 1024 * 1024
MAX_INDEX = 2 * 1024 * 1024


def publish(archive, catalog, target, expected_sha):
    with archive.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != expected_sha:
            raise ValueError('FlightGear source checksum mismatch')
    rows = json.loads(catalog.read_text(encoding='utf-8'))['airports']
    wanted = {next((r[i] for i in (2, 1, 4) if ICAO.fullmatch(r[i] or '')), None)
              for r in rows if r[13] == 1 and r[9] in ('large_airport', 'medium_airport', 'small_airport')}
    wanted.discard(None)
    index_path = target / 'index.json'
    index = json.loads(index_path.read_text(encoding='utf-8'))
    existing = {e['icao']: e for e in index['airports']}
    if len(existing) != len(index['airports']):
        raise ValueError('Duplicate existing source entry')
    for code, entry in existing.items():
        if not ICAO.fullmatch(code) or entry['path'] not in (code+'.dat', code+'/'+code+'.dat'):
            raise ValueError('Invalid existing source entry')
        data = (target / entry['path']).read_bytes()
        if hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest() != entry['gitBlobSha']:
            raise ValueError('Existing source checksum mismatch')
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        stage = Path(temp)
        entries, ambiguous, seen = {}, set(), set()
        header, block = [], []
        version, ended, started, total, mirror = None, False, False, 0, 0

        def flush():
            nonlocal mirror
            if not block:
                return
            head = block[0].split()
            meta = {}
            for line in block:
                t = line.split()
                if len(t) == 3 and t[0] == '1302' and t[1] in ('icao_id', 'icao_code'):
                    meta[t[1]] = t[2]
            code = meta.get('icao_id') or meta.get('icao_code') or (head[4] if len(head) > 4 else '')
            if code not in wanted or code in existing:
                return
            if code in seen:
                ambiguous.add(code)
                if code in entries:
                    path = stage / entries.pop(code)['path']
                    mirror -= path.stat().st_size
                    path.unlink()
                return
            seen.add(code)
            if not any(line.startswith('100 ') for line in block):
                return
            raw = ('\n'.join(header) + '\n\n' + ''.join(block) + '\n99\n').encode('utf-8')
            if len(raw) > MAX_PACK:
                return
            mirror += len(raw)
            if mirror > MAX_MIRROR:
                raise ValueError('Airport mirror exceeds release size budget')
            path = code + '.dat'
            (stage / path).write_bytes(raw)
            entries[code] = {'icao': code, 'path': path,
                             'gitBlobSha': hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest(),
                             'format': version, 'status': 'staged'}

        with gzip.open(archive, 'rt', encoding='utf-8-sig', errors='strict') as f:
            for line in f:
                total += len(line.encode('utf-8'))
                if total > MAX_SOURCE or len(line) > 1024 * 1024:
                    raise ValueError('Uncompressed source exceeds limit')
                t = line.split()
                if not t:
                    continue
                if ended:
                    raise ValueError('Data after EOF')
                if t[0] in ('1', '16', '17', '99') and version is not None:
                    flush()
                    block = []
                    started = True
                    if t[0] == '99':
                        ended = True
                    elif t[0] == '1':
                        block = [line]
                elif block:
                    block.append(line)
                    if len(block) > 150000:
                        raise ValueError('Airport block too large')
                elif not started:
                    if re.fullmatch(r'\d{3,4}', t[0]) and version is None:
                        version = int(t[0])
                    if len(header) >= 100:
                        raise ValueError('Unexpected source preamble length')
                    header.append(line.rstrip())
        if not ended or version not in (1130, 1200):
            raise ValueError('Source incomplete or format unsupported')
        combined = {**existing, **entries}
        output = {'schema': 1, 'source': 'FlightGear WS3 (X-Plane-derived apt.dat)',
                  'sourceSha256': expected_sha, 'airports': [combined[k] for k in sorted(combined)]}
        encoded = json.dumps(output, separators=(',', ':')).encode('utf-8')
        if len(encoded) > MAX_INDEX or len(combined) > 30000:
            raise ValueError('Airport source index exceeds client limit')
        for entry in entries.values():
            shutil.move(stage / entry['path'], target / entry['path'])
        index_path.write_bytes(encoded)
        print(json.dumps({'scheduledICAO': len(wanted), 'published': len(combined),
                          'new': len(entries), 'ambiguous': sorted(ambiguous),
                          'bytes': mirror, 'unavailable': len(wanted - combined.keys())}))
        return output


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('archive', type=Path)
    p.add_argument('catalog', type=Path)
    p.add_argument('target', type=Path)
    p.add_argument('sha256')
    a = p.parse_args()
    publish(a.archive, a.catalog, a.target, a.sha256)
