import {parseAirport,previewXpAirport} from './xplanePreview.js';
import {applyXpTaxiwayCorrections} from './xpTaxiwayCorrections.js';
import {xpAirportTestPreview} from './xpAirportTestPreview.js';
import {buildXpManualPushbackDraft} from './xpManualPushback.js';
import {stageXpInfrastructure} from './xplaneInfrastructureAdapter.js';
import {checkManualNativeHandoff} from './xpManualNativeHandoff.js';
import {stageXpDepartureProcedure} from './xpDepartureProcedure.js';
self.onmessage=({data:{airport,source,corrections,standId,modelId,waypoints,expectedSourceSha,expectedCorrectionKey,runwayEnd=null,waypointDraft=null,mode='manual'}})=>{
 try{
  const map=xpAirportTestPreview(source,airport,corrections);
  if(map.sourceSha!==expectedSourceSha||map.correctionKey!==expectedCorrectionKey)throw Error('Draft source or taxiway corrections changed');
  const draft=mode==='manual'?buildXpManualPushbackDraft(map,standId,modelId,waypoints):null;
  const lines=source.raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
  if(first<0||last<=first)throw Error('Incomplete source');
  const parsed=applyXpTaxiwayCorrections(parseAirport(lines.slice(first,last),source.format),source,corrections),a={...airport,icao:source.icao};
  const pack=stageXpInfrastructure(parsed,a,1),preview=previewXpAirport(parsed,a.id,a);
  const result=runwayEnd?stageXpDepartureProcedure({pack,source:parsed,preview,map,standId,modelId,runwayEnd,manualDraft:draft,waypointDraft}):checkManualNativeHandoff({pack,source:parsed,preview,draft});
  self.postMessage({ok:true,result});
 }catch(e){self.postMessage({ok:false,error:String(e?.message??e)});}
};
