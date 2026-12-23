// Shared native POE exercise, not production admission or normal save acceptance.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createXpMixedEnduranceScenario,TEN_TAIL_MODELS} from "../src/xpEnduranceScenario.js";
import {advanceLiveProgressiveDay,liveLabMarkers,liveLabReport} from "../src/progressiveLiveLab.js";
import {liveShape,liveShapesConflict} from "../src/liveAircraftGround.js";
import {arrivalStandClaims,arrivalStandPool} from "../src/progressiveArrivalStand.js";
import {previewTaxiInToStand} from "../src/progressiveTaxiIn.js";
import {xpArrivalStandAdmitted} from "../src/xplanePoeArrival.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
import {bearing,distance} from "../src/runwayPlanning.js";
import {computeTaxiRouteFromArrivalRelease} from "../src/taxiRouting.js";
import {standRoutingSource} from "../src/standLeadIn.js";
import {arrivalHandoffBlockedEdges} from "../src/xplanePoeArrival.js";
const gate=process.argv.includes("--gate224X")?"224X":process.argv.includes("--gate250")?250:process.argv.includes("--gate22")?22:process.argv.includes("--gate18")?18:null;
const ten=process.argv.includes("--ten");
const five=gate!==null||process.argv.includes("--five");
assert.ok(!ten||!five&&!process.argv.includes("--three"),"Select one fleet size");
const models=ten?[...TEN_TAIL_MODELS]:five?["777-300er","787-9","a320-200","787-8","a350-900ulr"]:process.argv.includes("--three")?["777-300er","787-9","a320-200"]:["777-300er","787-9"];
const transfer=process.argv.includes("--conditional-transfer");
const additionalDestStands=process.argv.includes("--alternatives")?3:0;
assert.ok(!transfer||(!ten&&!five&&models.length===2&&additionalDestStands===0),"Exact two-tail transfer mode only");
const SAMPLE_MIN=.25; // 15-second snapshots; five-minute samples miss short overlaps.
const dir="xp-mixed-results",sha=x=>createHash("sha256").update(x).digest("hex"),MIN=60000;
fs.mkdirSync(dir,{recursive:true});
const result={revision:process.env.GITHUB_SHA??null,models,additionalDestStands,sampleSeconds:SAMPLE_MIN*60,scope:"isolated shared native POE; sampled ground checks; no production admission",status:"preparing",simulatedMinutes:0,expectedLegs:ten?236:five?40:models.length*8,completed:0,replayVerified:false,simultaneousGround:false,simultaneousActive:false,legs:[]};
const save=()=>fs.writeFileSync(dir+"/summary.json",JSON.stringify(result,null,2));
save();
try{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(file=>{const bytes=fs.readFileSync(file,"utf8");(result.sources??=[]).push({file,sha256:sha(bytes)});return bytes;});
 save();
 let munichRaw=null;
 if(five||ten){
  const {normalizeXpSourceIndex,verifyXpSourceBytes}=await import("../src/xpSourceAcquisition.js");
  const base="https://kevinbraeunlin-sudo.github.io/FlightOps/xplane-preview/";
  async function bytes(url,limit){
   const response=await fetch(url,{signal:AbortSignal.timeout(60000)});assert.ok(response.ok,"Source HTTP "+response.status+" "+url);
   const reader=response.body.getReader(),chunks=[];let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error("Source exceeds bounded size");}chunks.push(value);}
   return Buffer.concat(chunks,total);
  }
  const index=JSON.parse((await bytes(base+"index.json",2*1024*1024)).toString("utf8"));
  assert.equal(index.sourceSha256,"82df60d737257f183b9a3c53aaaaf24ec5658a5f82656de7986ae9304afb6cce","Published source archive revision differs");
  const entry=normalizeXpSourceIndex(index).get("EDDM");assert.ok(entry,"EDDM not published");
  const file=base+entry.path,source=await verifyXpSourceBytes(await bytes(file,12*1024*1024),entry,{id:44,icao:"EDDM",lat:48.3538,lng:11.7861});
  munichRaw=source.raw;assert.equal(sha(munichRaw),"b3d881ef294eec754b05a678574180665fa8349ae0f8c4b18877eff454bcc2c8","EDDM raw source changed");
  result.sources.push({file,sha256:sha(munichRaw),gitBlobSha:source.gitBlobSha,archiveSha256:index.sourceSha256});save();
 }
 const {start,end,scenario,ctx,initial,preflight,expectedLegs}=createXpMixedEnduranceScenario(...raw,{modelIds:models,additionalDestStands,munichRaw,conditionalTransfer:transfer,sevenDay:ten});
 result.airports=scenario.mappedAirports.map(a=>a.icao);result.requestedHours=(end-start)/3600000;
 assert.equal(expectedLegs,transfer?5:ten?236:five?40:models.length*8);
 result.preflight=preflight;result.expectedLegs=expectedLegs;result.packHashes=Object.fromEntries(Object.entries(ctx.groundByAirport).map(([id,p])=>[id,sha(JSON.stringify(p))]));
 if(transfer){
  const {verifyActualConditionalTransfer}=await import("./verify-xp-gate-release.mjs");
  result.scope="actual shared two-tail occupied Gate67 handover";result.status="running";save();
  result.transfer=verifyActualConditionalTransfer({start,end,scenario,ctx,initial,preflight,expectedLegs});
  assert.deepEqual(Object.fromEntries(Object.entries(ctx.groundByAirport).map(([id,p])=>[id,sha(JSON.stringify(p))])),result.packHashes,"Source pack changed");
  result.status="completed";save();process.exit(0);
 }
 if(gate!==null){
  const {verifyGateRelease}=await import("./verify-xp-gate-release.mjs");
  result.scope="isolated Gate"+gate+" conditional release probe, real five-tail movement; not full endurance";
  result.expectedLegs=null;result.status="running";save();
  result.gateRelease=verifyGateRelease({start,end,scenario,ctx,initial,preflight,expectedLegs},gate);
  assert.deepEqual(Object.fromEntries(Object.entries(ctx.groundByAirport).map(([id,p])=>[id,sha(JSON.stringify(p))])),result.packHashes,"Source pack changed");
  result.status="completed";save();process.exit(0);
 }
 const trace=dir+"/samples.jsonl";fs.writeFileSync(trace,"");
 let state=initial,checkpoint=null;
 const prior=new Map(),keys=["OUT","OFF","ON","IN"],finite=Number.isFinite;
 const rowsOf=s=>Object.entries(s.records).sort((a,b)=>a[1].scheduled-b[1].scheduled||a[1].aircraftId-b[1].aircraftId);
 assert.equal(rowsOf(state).length,expectedLegs);
 assert.ok(rowsOf(state).every(([,r])=>Number.isSafeInteger(r.aircraftId)),"Unassigned fixture leg");
 result.status="running";save();
 for(let m=SAMPLE_MIN;m<=(end-start)/MIN;m+=SAMPLE_MIN){
  state=advanceLiveProgressiveDay(state,start+m*MIN,ctx);
  const rows=rowsOf(state),markers=liveLabMarkers(state,scenario),report=liveLabReport(state,scenario);
  result.simulatedMinutes=m;result.completed=rows.filter(([,r])=>finite(r.actual.IN)).length;
  result.legs=rows.map(([key,r])=>({key,aircraftId:r.aircraftId,modelId:scenario.profile.fleet.find(t=>t.id===r.aircraftId)?.modelId,number:r.number,scheduled:r.scheduled,actual:r.actual,originId:r.originId,destinationId:r.destinationId,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason??r.groundPreview?.approach?.reason??r.groundPreview?.towerWait??r.activationWait,departureStand:r.groundPreview?.stand?.id,arrivalStand:r.arrivalStand?.stand?.id,arrivalReservation:r.arrivalStand?{status:r.arrivalStand.status,reason:r.arrivalStand.reason,history:r.arrivalStand.history,releaseForecast:r.arrivalStand.releaseForecast??null,assignedAt:r.arrivalStand.assignedAt,leadMinutes:Number.isFinite(r.actual.ON)&&Number.isFinite(r.arrivalStand.assignedAt)?(r.actual.ON-r.arrivalStand.assignedAt)/60000:null,plan:r.arrivalStand.arrivalPlan?{runwayEnd:r.arrivalStand.arrivalPlan.runwayEnd,exitRef:r.arrivalStand.arrivalPlan.exitRef,releaseNodeId:r.arrivalStand.arrivalPlan.releaseNodeId,standId:r.arrivalStand.arrivalPlan.standId,taxiDistanceM:r.arrivalStand.arrivalPlan.taxiDistanceM,handoff:r.arrivalStand.arrivalPlan.handoff,plannedAt:r.arrivalStand.arrivalPlan.plannedAt}:null}:null,rollingTaxiInReason:r.groundPreview?.rollingTaxiInReason,landingRunway:r.groundPreview?.landing?.plan?.ident,landingStage:r.groundPreview?.landing?.stage,exit:r.groundPreview?.landing?.exit?{ref:r.groundPreview.landing.exit.exitRef,releaseNodeId:r.groundPreview.landing.exit.releaseNodeId,chain:r.groundPreview.landing.exit.chain}:null,rolloutDecision:r.groundPreview?.landing?.rolloutDecision,pose:r.groundPreview?.pose,blocker:r.groundPreview?.blocker,goArounds:r.groundPreview?.approach?.goAroundCount??0}));
  const active=rows.filter(([,r])=>finite(r.actual.OUT)&&!finite(r.actual.IN));
  // Capture the first stopped arrival before retries overwrite useful
  // evidence. Pure read-only probes; never replace the real route/pose.
  for(const [key,r] of active){
   if(r.groundPreview?.stage!=="Taxi-in waiting stand"||(result.stallProbes??[]).some(x=>x.key===key))continue;
   const t=state.tails.find(x=>x.id===r.aircraftId),airport=scenario.mappedAirports.find(a=>a.id===r.destinationId);
   if(!t||!airport)continue;
   try{
    const local={...ctx,data:ctx.groundByAirport[airport.id],profile:{...ctx.profile,homebase:airport}},barriers=runwayBarriers(local.data,airport);
    const candidates=ctx.environmentAt(state.cursor).stands[airport.id]??[],pool=arrivalStandPool(local,state,t,r,state.cursor,barriers,markers.filter(x=>!x.airborne&&x.airportId===airport.id).map(x=>({id:x.id,modelId:x.modelId,pose:x})),r.groundPreview.landing.plan);
    const probe=candidates.map(stand=>{
     const g=r.groundPreview,e=g.landing.exit,release=e.releaseNodeId,anchor=stand.nodeId,source=standRoutingSource(local.data,stand,"arrival"),nodes=source.graph.nodes,point=n=>({lat:n.lat,lng:n.lon}),turn=(a,b)=>Math.abs((a-b+540)%360-180);
     const blocked=new Set(source.graph.edges.filter(x=>x.kind==="runway").flatMap(x=>[x.from+":"+x.to,x.to+":"+x.from]));
     for(const edge of source.graph.edges){const n=edge.from===release?edge.to:edge.to===release?edge.from:null;if(n!=null&&nodes[n]&&turn(g.pose.heading,bearing(g.pose,point(nodes[n])))>5)blocked.add(release+":"+n);}
     const request={direction:"arrival",modelId:t.modelId,runwayId:e.runwayId,runwayEnd:g.landing.plan.ident,runwayNodeId:e.node,standId:stand.id,speedKt:22.5,wayIds:[],blockedNodeIds:(e.chain??[]).slice(0,-1).filter(n=>n!==release&&n!==anchor)};
     const graph=edges=>{try{const p=computeTaxiRouteFromArrivalRelease(source,{...request,blockedEdges:edges},release);return {nodes:p.nodes,distanceM:p.distanceM,terminalTurn:p.nodes.length>1?turn(bearing(point(nodes[p.nodes.at(-2)]),point(nodes[anchor])),bearing(stand.accessPath.at(-1),stand.accessPath.at(-2))):null};}catch(e){return {error:String(e?.message??e)};}};
     const admitted=xpArrivalStandAdmitted(local,stand,t.modelId);
     return {id:stand.id,label:stand.label,admitted,available:pool?.remaining.some(s=>s.id===stand.id)??false,route:!!previewTaxiInToStand(local,t.modelId,stand,g,barriers),...(admitted?{anchor,releaseDistanceM:distance(g.pose,point(nodes[release]))*1852,graph:graph(blocked),terminalFilteredGraph:graph(new Set([...blocked,...arrivalHandoffBlockedEdges(source,anchor,bearing(stand.accessPath.at(-1),stand.accessPath.at(-2)))]))}:{})};
    });
    (result.stallProbes??=[]).push({key,minute:m,airport:airport.icao,modelId:t.modelId,probe,rolloutDecision:r.groundPreview.landing.rolloutDecision,pose:r.groundPreview.pose,exit:r.groundPreview.landing.exit?.releaseNodeId});
   }catch(e){(result.stallProbes??=[]).push({key,error:String(e?.message??e)});}
  }
  result.simultaneousActive ||= new Set(active.map(([,r])=>r.aircraftId)).size>=2;
  const sample={minute:m,completed:result.completed,active:active.map(([key,r])=>({key,aircraftId:r.aircraftId,stage:r.groundPreview?.stage,reason:r.groundPreview?.reason??r.groundPreview?.towerWait})),blocked:report.blocked,waiting:report.waiting,runwayIntrusions:report.runwayIntrusions,cycles:report.cycles};
  result.latest=sample;fs.appendFileSync(trace,JSON.stringify(sample)+"\n");
  // Preserve the first actual cycle and first runway-exit stall rather than
  // only the end-of-week symptom. Include exact local paths and recovery
  // counters to distinguish a failed forward reroute from a forecast hold.
  if(!result.firstGroundCycle&&report.cycles?.length){
   const ids=new Set(report.cycles.flat()),airportIds=new Set(state.tails.filter(t=>ids.has(t.id)).map(t=>t.airportId));
   result.firstGroundCycle={minute:m,cursor:state.cursor,cycles:report.cycles,recovery:report.recovery,local:state.tails.filter(t=>airportIds.has(t.airportId)).map(t=>({id:t.id,modelId:t.modelId,airportId:t.airportId,phase:t.phase,flightKey:t.flightKey,groundPreview:state.records[t.flightKey]?.groundPreview}))};save();
  }
  if(!result.firstRunwayExitStall){
   const stalled=rows.find(([,r])=>r.groundPreview?.landing?.stage==="Awaiting runway exit");
   if(stalled){result.firstRunwayExitStall={minute:m,key:stalled[0],record:stalled[1],recovery:report.recovery};save();}
  }
  // Keep the 15-second safety/replay cadence. For the larger fixture,
  // persist the detailed summary every minute and on every caught failure.
  if(!ten||m%1===0)save();
  assert.equal(state.cursor,start+m*MIN);assert.equal(state.tails.length,models.length);
  assert.equal(report.runwayIntrusions,0,"Sampled unauthorized runway intrusion");
  assert.ok(markers.every(x=>[x.lat,x.lng,x.heading].every(finite)));
  for(const airport of scenario.mappedAirports){
   const ground=markers.filter(x=>x.airportId===airport.id&&!x.airborne),moving=ground.filter(x=>x.groundSpeedKt>.01);
   const taxi=moving.filter(x=>["Taxi-in","Taxi-out","Taxi route ready"].includes(state.records[state.tails.find(t=>t.id===x.id)?.flightKey]?.groundPreview?.stage));
   if(taxi.length>=2&&!result.firstSimultaneousTaxi)result.firstSimultaneousTaxi={minute:m,airport:airport.icao,aircraft:taxi.map(x=>({id:x.id,modelId:x.modelId,speedKt:x.groundSpeedKt,phase:x.phase}))};
   if(moving.length>=2&&!result.simultaneousGround){result.simultaneousGround=true;result.firstSimultaneousGround={minute:m,airport:airport.icao,aircraft:moving.map(x=>({id:x.id,modelId:x.modelId,phase:x.phase,speedKt:x.groundSpeedKt,lat:x.lat,lng:x.lng}))};}
   for(let i=0;i<ground.length;i++)for(let j=i+1;j<ground.length;j++){
    const a=ground[i],b=ground[j];
    assert.ok(!liveShapesConflict([liveShape(a,a.modelId,airport)],[liveShape(b,b.modelId,airport)]),"Sampled aircraft envelope overlap "+a.id+"/"+b.id+" at "+airport.icao);
   }
   const claims=arrivalStandClaims(state,{id:-1},airport.id),occupied=new Map(),reserved=new Map();
   for(const c of claims.occupied){
    assert.ok(!occupied.has(c.stand.id)||occupied.get(c.stand.id)===c.aircraftId,"Double physical stand occupancy");
    occupied.set(c.stand.id,c.aircraftId);
   }
   for(const c of claims.reservations){
    assert.ok(!reserved.has(c.stand.id)||reserved.get(c.stand.id)===c.aircraftId,"Double exclusive stand reservation");
    reserved.set(c.stand.id,c.aircraftId);
    const owner=occupied.get(c.stand.id);
    if(owner!=null&&owner!==c.aircraftId){
     const t=state.tails.find(x=>x.id===c.aircraftId),a=state.records[t?.flightKey]?.arrivalStand,f=a?.releaseForecast;
     assert.ok(f&&f.aircraftId===owner&&f.standId===c.stand.id,"Unexplained occupied stand reservation");
     assert.ok(!state.records[t.flightKey].actual.IN,"Conditional claim fabricated actual occupancy");
     result.conditionalStandObserved=true;
    }
   }
  }
  for(const [key,r] of rows){
   const old=prior.get(key)||{};
   for(const [i,k] of keys.entries()){
    if(finite(old[k]))assert.equal(r.actual[k],old[k],"Actual milestone changed");
    if(finite(r.actual[k]))assert.ok(i===0?r.actual[k]>=r.scheduled:finite(r.actual[keys[i-1]])&&r.actual[k]>r.actual[keys[i-1]],"Invalid actual OOOI "+key);
   }
   prior.set(key,{...r.actual});
  }
  for(const t of state.tails){
   const legs=rows.filter(([,r])=>r.aircraftId===t.id).map(([,r])=>r);
   for(let i=1;i<legs.length;i++)if(finite(legs[i].actual.OUT))assert.ok(finite(legs[i-1].actual.IN)&&legs[i].actual.OUT>legs[i-1].actual.IN,"Tail left before prior actual IN");
  }
  // Prefer replay during genuinely overlapping operations, not only idle parking.
  if(!checkpoint&&active.length>=2&&m<(end-start)/MIN-10)checkpoint={minute:m,state:JSON.parse(JSON.stringify(state))};
  if(checkpoint&&!result.replayVerified&&m===checkpoint.minute+10){
   let restored=checkpoint.state;for(let n=checkpoint.minute+SAMPLE_MIN;n<=m;n+=SAMPLE_MIN)restored=advanceLiveProgressiveDay(restored,start+n*MIN,ctx);
   assert.deepEqual(restored,state,"Shared mixed checkpoint replay diverged");result.replayVerified=true;save();
  }
 }
 assert.equal(result.completed,expectedLegs,"Uncompleted dated legs; inspect exact phase/stand evidence");
 assert.ok(result.simultaneousActive,"No actual overlapping active flights");
 assert.ok(result.simultaneousGround,"No sampled simultaneous moving ground traffic");
 if(ten){
  assert.ok(result.firstSimultaneousTaxi,"No sampled simultaneous ordinary taxi traffic");
  for(const leg of result.legs)assert.ok(Number.isFinite(leg.arrivalReservation?.leadMinutes)&&leg.arrivalReservation.leadMinutes>=20,"Reservation lead below twenty minutes: "+leg.key);
 }
 assert.ok(result.replayVerified,"No overlapping checkpoint replay");
 assert.ok(state.tails.every(t=>t.airportId===42),"Tail did not return home");
 assert.deepEqual(Object.fromEntries(Object.entries(ctx.groundByAirport).map(([id,p])=>[id,sha(JSON.stringify(p))])),result.packHashes,"Source pack mutated");
 result.status="passed";save();console.log("MIXED SUCCESS "+JSON.stringify({models,additionalDestStands,airports:result.airports,requestedHours:result.requestedHours,firstSimultaneousTaxi:result.firstSimultaneousTaxi??null,conditionalStandObserved:result.conditionalStandObserved??false,completed:result.completed,expectedLegs,sampleSeconds:result.sampleSeconds,firstSimultaneousGround:result.firstSimultaneousGround,simultaneousGround:result.simultaneousGround,replayVerified:result.replayVerified,preflight:result.preflight.map(({attempts,...x})=>x),legs:result.legs.map(x=>({key:x.key,modelId:x.modelId,actual:x.actual,arrivalStand:x.arrivalStand,arrivalReservation:x.arrivalReservation,goArounds:x.goArounds}))}));
}catch(e){result.status="failed";result.error=String(e?.stack??e);if(e?.preflight)result.failedPreflight=e.preflight;save();console.error(result.error);console.error("MIXED FAILURE "+JSON.stringify({models:result.models,airports:result.airports,firstSimultaneousTaxi:result.firstSimultaneousTaxi??null,conditionalStandObserved:result.conditionalStandObserved??false,simulatedMinutes:result.simulatedMinutes,completed:result.completed,expectedLegs:result.expectedLegs,sampleSeconds:result.sampleSeconds,firstSimultaneousGround:result.firstSimultaneousGround,simultaneousGround:result.simultaneousGround,simultaneousActive:result.simultaneousActive,replayVerified:result.replayVerified,preflight:result.preflight?.map(({attempts,...x})=>x),failedPreflight:result.failedPreflight?.icao??null,legs:result.legs,stallProbes:result.stallProbes,firstGroundCycle:result.firstGroundCycle?{minute:result.firstGroundCycle.minute,cycles:result.firstGroundCycle.cycles,recovery:result.firstGroundCycle.recovery}:null,firstRunwayExitStall:result.firstRunwayExitStall?{minute:result.firstRunwayExitStall.minute,key:result.firstRunwayExitStall.key}:null,latest:result.latest}));process.exitCode=1;}
