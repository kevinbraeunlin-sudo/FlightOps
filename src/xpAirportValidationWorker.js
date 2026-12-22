import {parseAirport,previewXpAirport} from './xplanePreview.js';
import {applyXpTaxiwayCorrections} from './xpTaxiwayCorrections.js';
import {stageXpInfrastructure} from './xplaneInfrastructureAdapter.js';
import {auditXpAirportPushbacks} from './xplaneAirportPushbackReport.js';
// Import runs on the browser worker, not the UI or simulation thread.
self.onmessage=({data:{airport,source}})=>{
 try{
  const lines=source.raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
  if(first<0||last<=first)throw Error('Incomplete X-Plane airport source');
  const parsed=applyXpTaxiwayCorrections(parseAirport(lines.slice(first,last),source.format),source,source.taxiwayCorrections??[]),a={...airport,icao:source.icao};
  const progress=message=>self.postMessage({progress:message});
  progress("Preparing taxiway and runway geometry…");
  const pack=stageXpInfrastructure(parsed,a,1),preview=previewXpAirport(parsed,a.id,a);
  self.postMessage({ok:true,report:auditXpAirportPushbacks(pack,parsed,preview,undefined,progress)});
 }catch(e){self.postMessage({ok:false,error:String(e?.message??e)});}
};
