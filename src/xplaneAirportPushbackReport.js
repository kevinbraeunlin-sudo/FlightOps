import {AIRCRAFT} from './aircraft.js';
import {aircraftCode} from './standCodes.js';
import {inferXpPushbacks} from './xplanePushbackTrial.js';
import {attachXpTaxiOut} from './xplaneTaxiOutTrial.js';
import {buildXpStandAccessCandidates} from './xplaneStandAccessTrial.js';
import {xpContourSurface,xpDiagnosticStandCompatibility} from './xplaneFleetContourAudit.js';
import {xpSourceNodeIndex} from './xplaneMandatoryTaxi.js';
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from './liveAircraftGround.js';
import {distance} from './runwayPlanning.js';
import {auditXpStandPushbacks} from './xplaneStandPushbackAudit.js';
import {checkXpNativePushback} from './xplaneNativePushbackCheck.js';
// All catalogue models, all source gates. Geometry candidates shared per code;
// actual native path, parked pose and runway protection checked per model.
export function auditXpAirportPushbacks(pack,source,preview,models=AIRCRAFT){
 if(pack?.source!=='x-plane-apt.dat'||pack.eligibleForProduction!==false||pack.code!==(source.metadata?.icao_id||source.metadata?.icao_code||source.ident)||preview.airportId!==pack.airportId)throw Error('Matched staging source required');
 const origin={id:pack.airportId,icao:pack.code,lat:pack.lat,lng:pack.lng};
 const surface=xpContourSurface(preview,origin),barriers=runwayBarriers(pack,origin),index=xpSourceNodeIndex(pack),groups=new Map();
 const native={liveGroundPath,livePose,liveRunwayLimit,distance};
 function prepare(model){
  const code=aircraftCode(model.wingspanM);if(!code)return [];
  if(groups.has(code))return groups.get(code);
  const options={minimumCode:code,diagnostic:true,reference:origin};
  const ordinary=attachXpTaxiOut(inferXpPushbacks(source,preview.pavement,preview.runways,options),source,preview.pavement,preview.runways,options).filter(t=>t.aligned&&t.taxiOut&&t.towSourceCode>=code&&t.taxiOut.sourceEdges?.length&&t.taxiOut.sourceEdges.every(e=>e.code&&e.code>=code)&&index.has(t.taxiOut.networkEndNode));
  // Include curved alternatives for all relevant gates, not just those with no straight candidate.
  const indices=source.stands.flatMap((s,i)=>s.kind==='gate'&&s.maxCode>=code&&models.some(m=>aircraftCode(m.wingspanM)===code&&xpDiagnosticStandCompatibility(pack,source,m,i).eligible)?[i]:[]);
  const curved=buildXpStandAccessCandidates(source,surface,code,'pushback',indices,{extended:true,alternatives:true}).filter(c=>c.taxiSamples?.length>=2&&index.has(c.networkSourceNode)).map(c=>({standIndex:c.standIndex,connection:'independent-curved-pushback',aligned:{samples:c.samples},taxiOut:{samples:c.taxiSamples,networkEndNode:c.networkSourceNode}}));
  const trials=[...ordinary,...curved].map(trial=>({standId:'xp-stand/'+trial.standIndex,trial}));groups.set(code,trials);return trials;
 }
 return {airport:pack.code,...auditXpStandPushbacks({stands:source.stands,models,compatibility:(model,i)=>xpDiagnosticStandCompatibility(pack,source,model,i),prepare,validate:(model,i,candidate)=>{
  const trial=candidate.trial,node=pack.graph.nodes[index.get(trial.taxiOut.networkEndNode)];
  if(!node||distance({lat:node.lat,lng:node.lon},{lat:trial.taxiOut.samples.at(-1).coordinates[1],lng:trial.taxiOut.samples.at(-1).coordinates[0]})*1852>.1)throw Error('Mapped network anchor mismatch');
  return checkXpNativePushback({stand:source.stands[i],modelId:model.id,trial,origin,surface,barriers,native});
 }})};
}
