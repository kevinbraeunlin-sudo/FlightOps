import {AIRCRAFT} from './aircraft.js';
import {aircraftCode} from './standCodes.js';
import {inferXpPushbacks} from './xplanePushbackTrial.js';
import {attachXpTaxiOut} from './xplaneTaxiOutTrial.js';
import {buildXpStandAccessCandidates,recoverXpStandAccessCandidates} from './xplaneStandAccessTrial.js';
import {groundSpeedProfile} from './groundSpeedProfiles.js';
import {xpContourSurface,xpDiagnosticStandCompatibility} from './xplaneFleetContourAudit.js';
import {xpSourceNodeIndex} from './xplaneMandatoryTaxi.js';
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from './liveAircraftGround.js';
import {distance} from './runwayPlanning.js';
import {auditXpStandPushbacks} from './xplaneStandPushbackAudit.js';
import {checkXpNativePushback,checkXpNativeStandAccess} from './xplaneNativePushbackCheck.js';
import {createXpAutomaticPushbackCollector} from './xpAutomaticPushback.js';
const nativeModelReady=model=>Number.isFinite(model.lengthM)&&model.lengthM>0&&Number.isFinite(model.wingspanM)&&model.wingspanM>0&&!!groundSpeedProfile(model.id);
// All catalogue models, all source gates. Geometry candidates shared per code;
// actual native path, parked pose and runway protection checked per model.
export function auditXpAirportPushbacks(pack,source,preview,models=AIRCRAFT,progress=()=>{}){
 if(pack?.source!=='x-plane-apt.dat'||pack.eligibleForProduction!==false||pack.code!==(source.metadata?.icao_id||source.metadata?.icao_code||source.ident)||preview.airportId!==pack.airportId)throw Error('Matched staging source required');
 const origin={id:pack.airportId,icao:pack.code,lat:pack.lat,lng:pack.lng};
 const surface=xpContourSurface(preview,origin),barriers=runwayBarriers(pack,origin),index=xpSourceNodeIndex(pack),groups=new Map();
 const native={liveGroundPath,livePose,liveRunwayLimit,distance},automatic=createXpAutomaticPushbackCollector();
 function prepare(model){
  if(!nativeModelReady(model))throw Error('Native aircraft dimensions or movement profile missing');
  const code=aircraftCode(model.wingspanM);if(!code)return [];
  if(groups.has(code))return groups.get(code);
  const options={minimumCode:code,diagnostic:true,reference:origin};
  const ordinary=attachXpTaxiOut(inferXpPushbacks(source,preview.pavement,preview.runways,options),source,preview.pavement,preview.runways,options).filter(t=>t.aligned&&t.taxiOut&&t.towSourceCode>=code&&t.taxiOut.sourceEdges?.length&&t.taxiOut.sourceEdges.every(e=>e.code&&e.code>=code)&&index.has(t.taxiOut.networkEndNode));
  // Include curved alternatives for all relevant gates, not just those with no straight candidate.
  const indices=source.stands.flatMap((s,i)=>s.kind==='gate'&&s.maxCode>=code&&models.some(m=>aircraftCode(m.wingspanM)===code&&xpDiagnosticStandCompatibility(pack,source,m,i).eligible)?[i]:[]);
  const curved=buildXpStandAccessCandidates(source,surface,code,'pushback',indices,{extended:true,alternatives:true}).filter(c=>c.taxiSamples?.length>=2&&index.has(c.networkSourceNode)).map(c=>({standIndex:c.standIndex,connection:'independent-curved-pushback',aligned:{samples:c.samples},taxiOut:{samples:c.taxiSamples,networkEndNode:c.networkSourceNode}}));
  const trials=[...ordinary,...curved].map(trial=>({standId:'xp-stand/'+trial.standIndex,trial}));groups.set(code,trials);return trials;
 }
 const report=auditXpStandPushbacks({stands:source.stands,models,progress,compatibility:(model,i)=>xpDiagnosticStandCompatibility(pack,source,model,i),prepare,validate:(model,i,candidate)=>{
  const trial=candidate.trial,node=pack.graph.nodes[index.get(trial.taxiOut.networkEndNode)];
  if(!node||distance({lat:node.lat,lng:node.lon},{lat:trial.taxiOut.samples.at(-1).coordinates[1],lng:trial.taxiOut.samples.at(-1).coordinates[0]})*1852>.1)throw Error('Mapped network anchor mismatch');
  const evidence=checkXpNativePushback({stand:source.stands[i],modelId:model.id,trial,origin,surface,barriers,native});
  automatic.capture('xp-stand/'+i,model.id,trial,evidence);return evidence;
 } });
 // A remote/tie-down is not a gate. Test independent forward access in both
 // directions with real profiles, but do not infer a self-taxi authorization.
 const remoteGroups=new Map(),remoteAccess=[];
 const remoteRows=report.rows.filter(r=>r.status==='not-exercised'&&r.standKind!=='gate');
 for(const [remoteIndex,row] of remoteRows.entries()){
  if(remoteIndex%10===0)progress('Testing remote access '+(remoteIndex+1)+'/'+remoteRows.length); 
  const model=models.find(m=>m.id===row.modelId),i=Number(row.standId.split('/')[1]),stand=source.stands[i],base={standId:row.standId,standName:row.standName,modelId:row.modelId,procedureVerified:false,operational:false};
  if(stand.kind!=='tie_down'||!nativeModelReady(model)){remoteAccess.push({...base,arrival:{status:'not-exercised'},departure:{status:'not-exercised'},reason:stand.kind!=='tie_down'?'Unknown ramp procedure':'Native aircraft dimensions or movement profile missing'});continue;}
  const code=aircraftCode(model.wingspanM);
  if(!remoteGroups.has(code)){
   const indices=source.stands.flatMap((s,i)=>s.kind==='tie_down'&&s.maxCode>=code?[i]:[]);
   remoteGroups.set(code,Object.fromEntries(['arrival','departure'].map(direction=>[direction,new Map(recoverXpStandAccessCandidates(source,surface,code,direction,indices).map(c=>[c.standIndex,c]))])));
  }
  const inspect=direction=>{try{const candidate=remoteGroups.get(code)[direction].get(i),node=pack.graph.nodes[index.get(candidate?.networkSourceNode)];if(!node)throw Error('Independent mapped access unresolved');return checkXpNativeStandAccess({stand,modelId:model.id,candidate,anchor:{lat:node.lat,lng:node.lon},direction,origin,surface,barriers,native});}catch(e){return {status:'blocked',reason:String(e?.message??e)};}};
  remoteAccess.push({...base,arrival:inspect('arrival'),departure:inspect('departure')});
 }
 return {airport:pack.code,...report,remoteAccess,automaticPushback:automatic.report()};
}
