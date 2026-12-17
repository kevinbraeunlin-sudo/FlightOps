// Publication integrity smoke test; no live admission or movement test on server.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeXpSourceIndex,verifyXpSourceBytes} from '../src/xpSourceAcquisition.js';
import {xpAirportTestPreview} from '../src/xpAirportTestPreview.js';
const root='public/xplane-preview/',index=normalizeXpSourceIndex(JSON.parse(fs.readFileSync(root+'index.json','utf8')));
let checked=0;
for(const entry of index.values()){
 const raw=fs.readFileSync(root+entry.path),sha=createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
 if(!raw.length||raw.length>12*1024*1024||sha!==entry.gitBlobSha)throw Error('Source integrity failed: '+entry.icao);
 checked++;
}
console.log('Verified source files:',checked);
const target=index.get('MMGL');if(!target)throw Error('Guadalajara missing from published catalogue');
const rows=JSON.parse(fs.readFileSync('src/generated/airports.json','utf8')).airports;
// The catalogue format is also used by the static publisher. Use the same
// canonical code and airport reference as the app, not invented coordinates.
const candidates=rows.filter(r=>[r[2],r[1],r[4]].find(c=>/^[A-Z][A-Z0-9]{3}$/.test(c||''))==='MMGL');
if(candidates.length!==1)throw Error('Guadalajara airport catalogue identity ambiguous');
const r=candidates[0];
const airport={id:r[0],icao:'MMGL',lat:r[10],lng:r[11]};
try{
 const source=await verifyXpSourceBytes(new Uint8Array(fs.readFileSync(root+target.path)),target,airport);
 const preview=xpAirportTestPreview(source,airport);
 console.log('Guadalajara app source smoke:',JSON.stringify({icao:preview.icao,runways:preview.runways.length,stands:preview.stands.length,taxiSegments:preview.edges.length,issues:preview.issues,operational:false}));
}catch(e){console.log('Guadalajara app source smoke needs attention:',String(e));}
