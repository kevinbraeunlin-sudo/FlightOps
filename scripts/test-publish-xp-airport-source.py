import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('publish', Path(__file__).with_name('publish-xp-airport-source.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class MirrorTest(unittest.TestCase):
    def test_selects_scheduled_and_canonical_identity_preserves_existing(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            target = p/'public'; target.mkdir()
            old = b'I\n1200 Version\n1 1 0 0 MMMX Existing\n99\n'
            (target/'MMMX.dat').write_bytes(old)
            entry = {'icao':'MMMX','path':'MMMX.dat','gitBlobSha':hashlib.sha1(f'blob {len(old)}\0'.encode()+old).hexdigest(),'format':1200,'status':'staged'}
            (target/'index.json').write_text(json.dumps({'schema':1,'airports':[entry]}))
            catalog = p/'catalog.json'
            def row(ident, code, scheduled):
                return [1,ident,code,'','', '', 'Airport','','','large_airport',0,0,0,scheduled]
            catalog.write_text(json.dumps({'airports':[row('MMMX','MMMX',1),row('ALT','MMGL',1),row('EDDF','EDDF',0),row('EDDM','EDDM',1)]}))
            archive = p/'data.gz'
            raw = 'I\n1200 Version\n1 1 0 0 MMMX Replacement\n100 runway\n1 1 0 0 ALT New\n1302 icao_code MMGL\n100 runway\n1 1 0 0 EDDF Excluded\n100 runway\n1 1 0 0 EDDM Duplicate\n100 runway\n1 1 0 0 EDDM Duplicate2\n100 runway\n99\n'
            archive.write_bytes(gzip.compress(raw.encode()))
            sha = hashlib.sha256(archive.read_bytes()).hexdigest()
            out = m.publish(archive,catalog,target,sha)
            self.assertEqual([x['icao'] for x in out['airports']], ['MMGL','MMMX'])
            self.assertEqual((target/'MMMX.dat').read_bytes(),old)
            self.assertFalse((target/'EDDF.dat').exists()); self.assertFalse((target/'EDDM.dat').exists())
            data=(target/'MMGL.dat').read_bytes()
            self.assertTrue(data.endswith(b'99\n')); self.assertIn(b'1302 icao_code MMGL',data)
            self.assertEqual(out['airports'][0]['gitBlobSha'],hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest())
            before=(target/'index.json').read_bytes()
            with self.assertRaisesRegex(ValueError,'checksum'):
                m.publish(archive,catalog,target,'0'*64)
            self.assertEqual((target/'index.json').read_bytes(),before)


if __name__ == '__main__':
    unittest.main()
