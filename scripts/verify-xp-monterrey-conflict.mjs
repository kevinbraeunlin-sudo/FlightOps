// Real shared native POE, two independently staged aircraft, no pose injection.
import fs from "node:fs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createXpMixedEnduranceScenario} from "../src/xpEnduranceScenario.js";
import {advanceLiveProgressiveDay,liveLabMarkers,liveLabReport} from "../src/progressiveLiveLab.js";
import {liveShape,liveShapesConflict,liveRunwayIntrusion,runwayBarriers} from "../src/liveAircraftGround.js";
import {physicalRunway} from "../src/runwayIdentity.js";
import {finalCoordinates} from "../src/progressiveApproach.js";
import {towerOwners} from "../src/progressiveTower.js";
import {landingOwners} from "../src/progressiveLanding.js";
import {progressiveExitCandidates} from "../src/progressiveRunwayExit.js";
import {liveGroundPreviewPath} from "../src/liveGroundPreviewPath.js";
import {liveStoppingShapes} from "../src/liveAircraftGround.js";
const mode=process.argv[2];assert.ok(["final","gate"].includes(mode));
const MIN=60000,dir="xp-conflict-results",sha=x=>createHash("sha256").update(x).digest("hex");
fs.mkdirSync(dir,{recursive:true});
const result={revision:process.env.GITHUB_SHA??null,mode,status:"preparing",evidence:[],checks:0};
const save=()=>fs.writeFileSync(dir+"/summary.json",JSON.stringify(result,null,2));
save();
try{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(file=>{const x=fs.readFileSync(file,"utf8");(result.sources??=[]).push({file,sha256:sha(x)});return x;});
 const f=createXpMixedEnduranceScenario(...raw,{runwayConflict:mode}),{start,initial,ctx,scenario}=f,airport=scenario.mappedAirports.find(a=>a.icao==="MMMY"),barriers=runwayBarriers(ctx.groundByAirport[airport.id],airport);
 result.preflight=f.preflight;result.packHashes=Object.fromEntries(Object.entries(ctx.groundByAirport).map(([id,p])=>[id,sha(JSON.stringify(p))]));
 const records=Object.entries(initial.records),[depKey]=records.find(([,r])=>r.aircraftId===1&&r.originId===airport.id),[arrKey]=records.find(([,r])=>r.aircraftId===2&&r.destinationId===airport.id);
 const [firstKey]=records.find(([,r])=>r.aircraftId===1&&r.destinationId===airport.id);
 let state=advanceLiveProgressiveDay(initial,start+525*MIN,ctx),signature=null,checkpoint=null;
 assert.ok(state.records[firstKey].actual.IN<state.cursor,"Departing owner must have arrived normally at MMMY");
 result.status="running";
 for(let at=state.cursor;at<=start+615*MIN;at+=1000){
  state=advanceLiveProgressiveDay(state,at,ctx);
  const d=state.records[depKey],r=state.records[arrKey],g=d.groundPreview,a=r.groundPreview,l=a?.landing;
  const dep=state.tails.find(t=>t.id===1),arr=state.tails.find(t=>t.id===2),owners=towerOwners(state,airport.id),arrOwners=landingOwners(state,airport.id,airport);
  const markers=liveLabMarkers(state,scenario),ground=markers.filter(x=>x.airportId===airport.id&&!x.airborne),report=liveLabReport(state,scenario);
  assert.equal(report.runwayIntrusions,0);
  for(let i=0;i<ground.length;i++)for(let j=i+1;j<ground.length;j++)assert.ok(!liveShapesConflict([liveShape(ground[i],ground[i].modelId,airport)],[liveShape(ground[j],ground[j].modelId,airport)]),"Ground footprint overlap at "+new Date(at).toISOString());
  const depRunway=g?.tower?.plan?.ident??g?.taxi?.runwayEnd??g?.runwayEnd??"11",arrRunway=l?.plan?.ident??a?.approach?.runway?.ident;
  const same=!!arrRunway&&physicalRunway(depRunway)===physicalRunway(arrRunway),final=l?.stage==="Final"||a?.approach?.stage==="Final"&&!l,rolling=!!l&&["Landing roll","Runway exit","Awaiting runway exit"].includes(l.stage);
  const held=g?.stage==="Holding point",exitHeld=typeof g?.blocker==="string"&&(g.blocker==="arrival-exit:2"||g.blocker.startsWith("opposing-taxi:2:1:"))&&g.motion?.v<=.01,waiting=dep.airportId===airport.id&&d.actual.OUT==null&&["Ready for departure","Final checks","Boarding","Ground handling"].includes(dep.phase);
  const pose=a?.pose,rw=l?.plan??a?.approach?.runway,along=final&&pose&&rw?finalCoordinates(rw,pose).alongNm:null;
  if(mode==="final"&&g?.stage==="Taxi-out"&&Number.isFinite(g.departureWindowForecast?.clearAt)&&!result.earlyTaxi){result.earlyTaxi={at,forecast:g.departureWindowForecast,arrivalStage:a?.approach?.stage};save();}
  if(held){assert.ok(Number.isFinite(d.towerContactAt)&&d.towerContactAt<=at,"Actual runway holding point must be on Tower frequency");result.towerContactAt??=d.towerContactAt;}
  if(same&&l?.stage==="Final"&&owners.some(o=>o.id===1&&o.key===l.plan.key&&["Line-up","Line-up ready","Takeoff","Initial climb"].includes(o.stage))){assert.equal(l.clearance?.granted,false,"Landing clearance granted while actual departure owns runway");result.withheldDuringDeparture??={at,reason:l.clearance?.reason};}
  if(same&&(final||rolling)&&waiting){result.gateOverlap??={at,phase:dep.phase,arrivalStage:l?.stage??a?.approach?.stage,alongNm:along};if(dep.phase==="Ready for departure")result.readyGateOverlap??={at,phase:dep.phase,arrivalStage:l?.stage??a?.approach?.stage,alongNm:along};}
  if(same&&final&&held){
   result.holdingFinal??={at,wait:g.towerWait,alongNm:along,window:g.arrivalWindow};
   if(g.towerWait==="Arrival window insufficient")result.windowDenied??={at,alongNm:along,window:g.arrivalWindow};
  }
  if(same&&final&&exitHeld){
   result.groundHoldFinal??={at,alongNm:along,stage:g.stage,reason:g.reason,progress:g.motion.s,end:g.motion.end};
   assert.ok(g.motion.s<g.motion.end,"Ground hold must precede the obstructing path endpoint");
   assert.deepEqual(liveRunwayIntrusion(g.pose,dep.modelId,airport,barriers),[],"Ground exit hold inside runway protection");
  }
  if(typeof g?.blocker==="string"&&g.blocker.startsWith("opposing-taxi:2:1:")&&g.motion?.v<=.01){result.opposingHold??={at,pose:g.pose,progress:g.motion.s,blocker:g.blocker,reason:g.reason};assert.deepEqual(liveRunwayIntrusion(g.pose,dep.modelId,airport,barriers),[],"Opposing taxi hold inside runway protection");}
  if(result.opposingHold&&!result.opposingRelease&&g?.stage==="Taxi-out"&&g.motion?.s>result.opposingHold.progress+5&&!String(g.blocker).startsWith("opposing-taxi:")){result.opposingRelease={at,progress:g.motion.s,arrivalVacatedAt:l?.vacatedAt,arrivalIn:r.actual.IN??null,arrivalProgress:a?.motion?.s};save();}
  if(same&&rolling&&held)result.holdingRollout??={at,wait:g.towerWait,arrivalStage:l.stage};
  if(same&&(final||rolling)&&["Pushback","Taxi route ready","Taxi-out"].includes(g?.stage))result.concurrentTaxi??={at,depStage:g.stage,arrivalStage:l?.stage??a?.approach?.stage};
  if(l&&["Landing roll","Awaiting runway exit"].includes(l.stage)&&!(result.exitDiagnostics??[]).some(x=>x.stage===l.stage)){
   const vs=ground.map(p=>{const t=state.tails.find(x=>x.id===p.id),q=state.records[t.flightKey]?.groundPreview,m=q?.motion;return {id:t.id,modelId:t.modelId,pose:p,...(m&&!m.complete&&["Taxi route ready","Taxi-out","Taxi-in"].includes(q.stage)?{path:liveGroundPreviewPath(t,q),s:m.s,v:m.v,end:m.end}:{})};});
   const base=progressiveExitCandidates(ctx.groundByAirport[airport.id],airport,barriers,l,a.pose,[],[],2,"Normal",0,null,true);
   const live=progressiveExitCandidates(ctx.groundByAirport[airport.id],airport,barriers,l,a.pose,vs,[...owners,...arrOwners],2,"Normal",0,null,true);
   (result.exitDiagnostics??=[]).push({at,stage:l.stage,arrivalPose:a.pose,departurePose:g?.pose,departureMotion:g?.motion,departureReason:g?.reason,departureBlocker:g?.blocker,departureRoute:g?.taxi?.route,exitReason:l.exitReason,base:base.map(e=>({ref:e.exitRef,node:e.releaseNodeId,chain:e.chain,conflictingVehicles:vs.filter(v=>v.id!==2&&liveShapesConflict(e.shapes,liveStoppingShapes(v,airport))).map(v=>v.id),conflictingOwners:[...owners,...arrOwners].filter(o=>o.id!==2&&liveShapesConflict(e.shapes,o.fullShapes??o.shapes??[])).map(o=>({id:o.id,stage:o.stage,key:o.key}))})),live:live.map(e=>({ref:e.exitRef,node:e.releaseNodeId}))});save();
  }
  if(same&&rolling){
   assert.ok(!owners.some(o=>o.id===1&&o.key===l.plan.key&&["Takeoff","Initial climb"].includes(o.stage)),"Departure rolling/climbing on occupied landing runway");
  }
  if(held&&g?.towerWait&&same&&(final||rolling)){
   assert.equal(g.motion?.v,0,"Holding point must remain stationary");
   assert.deepEqual(liveRunwayIntrusion(g.pose,dep.modelId,airport,barriers),[],"Holding aircraft inside runway protection");
  }
  const sig=JSON.stringify([dep.phase,g?.stage,g?.towerWait,arr.phase,a?.stage,l?.stage,arrRunway,depRunway,g?.tower?.stage]);
  if(sig!==signature){result.evidence.push({at,depPhase:dep.phase,depStage:g?.stage,depWait:g?.towerWait,depRunway,arrivalPhase:arr.phase,arrivalStage:a?.stage,landingStage:l?.stage,arrRunway,alongNm:along,depOut:d.actual.OUT,depOff:d.actual.OFF,arrivalOn:r.actual.ON,arrivalIn:r.actual.IN,vacatedAt:l?.vacatedAt,runwayOwners:[...owners,...arrOwners].map(o=>({id:o.id,stage:o.stage,key:o.key,ident:o.ident}))});signature=sig;save();}
  if(!checkpoint&&(mode==="final"&&result.earlyTaxi||same&&final&&(held||exitHeld)))checkpoint={at,state:structuredClone(state)};
  if(checkpoint&&!result.replay&&at===checkpoint.at+30000){let replay=checkpoint.state;for(let t=checkpoint.at+1000;t<=at;t+=1000)replay=advanceLiveProgressiveDay(replay,t,ctx);assert.deepEqual(replay,state,"Conflict checkpoint replay diverged");result.replay=true;}
  result.checks++;
  if(d.actual.IN!=null&&r.actual.IN!=null)break;
 }
 const d=state.records[depKey],r=state.records[arrKey],g=d.groundPreview,l=r.groundPreview?.landing;
 result.departure={actual:d.actual,runway:g?.tower?.plan?.ident,grantedAt:g?.tower?.grantedAt,rollAt:g?.tower?.rollAt,offAt:g?.tower?.offAt,handoffAt:g?.tower?.handoffAt,stage:g?.stage};
 result.arrival={actual:r.actual,runway:l?.plan?.ident,vacatedAt:l?.vacatedAt,grantedAt:l?.grantedAt,exit:l?.exit?.exitRef,stage:r.groundPreview?.stage,goArounds:r.groundPreview?.approach?.goAroundCount??0,stand:r.arrivalStand?.stand?.id};
 result.terminalGround={report:liveLabReport(state,scenario),aircraft:[d,r].map(rec=>{const q=rec.groundPreview;return {id:rec.aircraftId,stage:q?.stage,pose:q?.pose,motion:q?.motion,blocker:q?.blocker,reason:q?.reason,towerWait:q?.towerWait,crossingYields:q?.crossingYields,lastRecovery:q?.lastRecovery,route:q?.taxiIn?.route??q?.taxi?.route};})};
 // Departure return leg may finish later than the conflict observation window.
 assert.ok(Number.isFinite(d.actual.OFF)&&Number.isFinite(r.actual.IN),"Actual departure and inbound on-block must complete");
 assert.ok(Number.isFinite(d.towerContactAt)&&d.towerContactAt<=g.tower.grantedAt,"Tower contact must precede runway entry");
 if(mode==="gate"){
  assert.ok(result.opposingHold&&result.opposingRelease,"Actual opposing taxi hold and release must be observed for late arrival");
  assert.ok(Number.isFinite(result.opposingRelease.arrivalVacatedAt)&&result.opposingRelease.at>=result.opposingRelease.arrivalVacatedAt&&result.opposingRelease.at<r.actual.IN,"Departure must resume after arrival vacates and before arrival on-block");
 }
 assert.equal(physicalRunway(result.departure.runway),physicalRunway(result.arrival.runway),"Conflict must use same physical runway");
 assert.ok(Number.isFinite(l?.vacatedAt)&&(g.tower.rollAt>=l.vacatedAt||Number.isFinite(g.tower.handoffAt)&&g.tower.handoffAt<r.actual.ON),"Takeoff overlaps actual landing runway occupancy");
 if(mode==="final"){assert.ok(result.earlyTaxi&&!result.opposingHold,"Early clear departure must not be held for distant arrival");assert.ok(Number.isFinite(g.tower.handoffAt)&&g.tower.handoffAt<r.actual.ON,"Early departure must fully clear before inbound touchdown");assert.equal(result.arrival.goArounds,0,"Do not make the inbound go around to create a departure window");assert.ok(result.replay,"No replay of actual early departure window");}
 if(mode==="gate")assert.ok(result.readyGateOverlap||result.concurrentTaxi,"No ready gate/early taxi overlap with landing traffic");
 assert.deepEqual(Object.fromEntries(Object.entries(ctx.groundByAirport).map(([id,p])=>[id,sha(JSON.stringify(p))])),result.packHashes);
 result.status="passed";save();console.log("MONTERREY_CONFLICT "+JSON.stringify(result));
}catch(e){result.status="failed";result.error=String(e?.stack??e);if(e.preflight)result.failedPreflight=e.preflight;save();console.error("MONTERREY_CONFLICT "+JSON.stringify(result));process.exitCode=1;}
