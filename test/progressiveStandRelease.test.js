import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createXpEnduranceScenario} from "../src/xpEnduranceScenario.js";
import {forecastStandRelease,standReleaseWindow,standReleaseArrivalETA,STAND_RELEASE_WINDOW_MS,STAND_RELEASE_MARGIN_MS} from "../src/progressiveStandRelease.js";
import {reserveArrivalStand,arrivalStandPool,arrivalStandClaims,groundArrivalReservation} from "../src/progressiveArrivalStand.js";
import {createArrivalPlanProbe} from "../src/progressiveArrivalPlan.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
import {offset,airportRunwayCandidates} from "../src/runwayPlanning.js";
const MIN=60000;
test("release window includes twenty minutes but requires a two-minute arrival margin",()=>{
 const now=1000000;
 assert.equal(standReleaseWindow(now+20*MIN,now,now+22*MIN),true);
 assert.equal(standReleaseWindow(now+20*MIN+1,now,now+30*MIN),false);
 assert.equal(standReleaseWindow(now+20*MIN,now,now+22*MIN-1),false);
 assert.equal(standReleaseWindow(now-1,now,now+30*MIN),false);
 assert.equal(standReleaseWindow(now,now,null),false);
 assert.equal(STAND_RELEASE_WINDOW_MS,20*MIN);assert.equal(STAND_RELEASE_MARGIN_MS,2*MIN);
});
test("native conditional reservation retains parked owner, excludes competitors, rejects delayed or blocked departure and confirms only actual clearance",()=>{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const fixture=createXpEnduranceScenario(...raw,{homeStandId:"xp-stand/57"});
 const now=fixture.start+60*MIN,airport=fixture.scenario.mappedAirports[1],stand=fixture.ctx.environmentAt(now).stands[airport.id][0];
 const route=fixture.scenario.profile.routes.find(r=>r.origin.id===airport.id),inRoute=fixture.scenario.profile.routes.find(r=>r.destination.id===airport.id);
 const ctx={...fixture.ctx,data:fixture.ctx.groundByAirport[airport.id],profile:{...fixture.ctx.profile,homebase:airport,fleet:[1,2,3].map(id=>({...fixture.ctx.profile.fleet[0],id}))}};
 const depart={id:1,modelId:"777-300er",airportId:airport.id,phase:"Ready for departure",readyAt:now,flightKey:"departure",tasks:[]};
 const inbound={id:2,modelId:depart.modelId,airportId:null,phase:"Airborne",flightKey:"inbound"},competitor={...inbound,id:3,flightKey:"competitor"};
 const d={aircraftId:1,routeId:route.id,originId:airport.id,destinationId:route.destination.id,scheduled:now+5*MIN,actual:{},status:"ready"};
 const r={aircraftId:2,routeId:inRoute.id,originId:inRoute.origin.id,destinationId:airport.id,scheduled:now-30*MIN,estimatedArrival:now+25*MIN,actual:{OFF:now-30*MIN},groundPreview:{pose:{...offset(airport,270,160),heading:90,groundSpeedKt:360,altitudeFt:25000,airborne:true},center:{remainingNm:160,stage:"Cruise"}}};
 const other={...structuredClone(r),aircraftId:3};
 const state={tails:[depart,inbound,competitor],records:{departure:d,inbound:r,competitor:other},parkedStands:{1:stand}};
 const b=runwayBarriers(ctx.data,airport),vehicles=[{id:1,modelId:depart.modelId,pose:{...stand.position,heading:stand.heading,groundSpeedKt:0}}];
 const eta=standReleaseArrivalETA(r,now,airport),claim={aircraftId:1,airportId:airport.id,stand};
 const before=JSON.stringify(state);
 const release=forecastStandRelease(ctx,state,claim,inbound,stand,now,eta,b,vehicles);
 assert.ok(release,"Expected verified native departure to clear stand within window");
 assert.ok(release.estimatedReleaseAt+STAND_RELEASE_MARGIN_MS<=eta);
 assert.equal(JSON.stringify(state),before);
 const runways=airportRunwayCandidates(airport,90,"arrival",ctx.environmentAt(now),ctx.profile,inbound.modelId);
 const probe=createArrivalPlanProbe(ctx,inbound,r,now,b,runways);
 const a=reserveArrivalStand(ctx,state,inbound,r,now,b,vehicles,"Early arrival planning",null,probe);
 assert.equal(a.status,"Reserved");assert.equal(a.releaseForecast.aircraftId,1);assert.equal(a.stand.id,stand.id);
 assert.equal(JSON.stringify(state),before);
 r.arrivalStand=a;
 const claims=arrivalStandClaims(state,{id:-1},airport.id);
 assert.equal(claims.occupied[0].aircraftId,1);assert.equal(claims.reservations[0].aircraftId,2);
 assert.equal(arrivalStandPool(ctx,state,inbound,r,now,b,vehicles).pick([stand]),null,"actual ground must not use a conditional claim");
 const c=reserveArrivalStand(ctx,state,competitor,other,now,b,vehicles,"Early arrival planning",null,()=>({standId:stand.id}));
 assert.equal(c.status,"Pending","competing inbound cannot reserve the same stand");
 const restored=structuredClone(state);
 assert.deepEqual(reserveArrivalStand(ctx,restored,restored.tails[1],restored.records.inbound,now+1000,b,vehicles,"Approach",null,probe),reserveArrivalStand(ctx,state,inbound,r,now+1000,b,vehicles,"Approach",null,probe));
 d.groundPreview={stage:"Blocked",reason:"No verified pushback"};
 const lost=reserveArrivalStand(ctx,state,inbound,r,now+1000,b,vehicles,"Approach",null,probe);
 assert.equal(lost.status,"Pending");assert.equal(lost.history.at(-1).standId,stand.id);
 delete d.groundPreview;d.scheduled=now+21*MIN;
 assert.equal(forecastStandRelease(ctx,state,claim,inbound,stand,now,eta,b,vehicles),null);
 d.scheduled=now+5*MIN;
 assert.equal(forecastStandRelease(ctx,state,claim,inbound,stand,now,now+2*MIN,b,vehicles),null);
 // OUT alone does not clear the physical envelope.
 d.actual.OUT=now+1000;delete state.parkedStands[1];
 assert.equal(arrivalStandPool(ctx,state,inbound,r,now+2000,b,vehicles).pick([stand]),null);
 // A separately verified physical vacancy confirms the same reservation.
 depart.airportId=null;
 const confirmed=reserveArrivalStand(ctx,state,inbound,r,now+3000,b,[],"Approach",null,probe);
 assert.equal(confirmed.status,"Reserved");assert.equal(confirmed.releaseForecast,undefined);assert.equal(confirmed.assignedAt,now);
 assert.equal(groundArrivalReservation(r,inbound,stand,now+3000).releaseForecast,undefined);
 assert.equal(r.actual.ON,undefined);assert.equal(r.actual.IN,undefined);
});

import {advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
import {liveShape,liveShapesConflict} from "../src/liveAircraftGround.js";
test("native actual departure lifecycle protects a conditionally reserved stand until physical vacancy",()=>{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const f=createXpEnduranceScenario(...raw,{homeStandId:"xp-stand/57"});
 const now=f.start+527*MIN,airport=f.scenario.mappedAirports[1],stand=f.ctx.environmentAt(now).stands[airport.id][0];
 const ctx={...f.ctx,data:f.ctx.groundByAirport[airport.id],profile:{...f.ctx.profile,homebase:airport,fleet:[1,2,3].map(id=>({...f.ctx.profile.fleet[0],id}))}};
 const inbound={id:2,modelId:"777-300er",airportId:null,phase:"Airborne",flightKey:"probe-inbound"},competitor={...inbound,id:3,flightKey:"probe-competitor"};
 const route=f.scenario.profile.routes.find(r=>r.destination.id===airport.id);
 const r={aircraftId:2,routeId:route.id,originId:route.origin.id,destinationId:airport.id,scheduled:now-40*MIN,estimatedArrival:now+30*MIN,actual:{OUT:now-40*MIN,OFF:now-35*MIN},groundPreview:{pose:{...offset(airport,270,160),heading:90,groundSpeedKt:360,altitudeFt:25000,airborne:true},center:{remainingNm:160,stage:"Cruise"}}};
 const other={...structuredClone(r),aircraftId:3};
 // Real owner state is advanced only by the original native POE. Inbound
 // records are read-only allocation probes, not simulated or credited flights.
 const inspect=s=>({...s,tails:[...s.tails,inbound,competitor],records:{...s.records,"probe-inbound":r,"probe-competitor":other}});
 const vehicles=s=>s.tails.filter(t=>t.airportId===airport.id).flatMap(t=>{
  const g=s.records[t.flightKey]?.groundPreview,p=s.parkedStands[t.id],pose=g?.pose??(p&&{...p.position,heading:p.heading,groundSpeedKt:0});
  return pose?[{id:t.id,modelId:t.modelId,pose}]:[];
 });
 let state=advanceLiveProgressiveDay(f.initial,now,f.ctx);
 const b=runwayBarriers(ctx.data,airport),runways=airportRunwayCandidates(airport,90,"arrival",ctx.environmentAt(now),ctx.profile,inbound.modelId);
 const probe=createArrivalPlanProbe(ctx,inbound,r,now,b,runways);
 const a=reserveArrivalStand(ctx,inspect(state),inbound,r,now,b,vehicles(state),"Early arrival planning",null,probe);
 assert.equal(a.status,"Reserved",JSON.stringify({reservation:a,owner:state.tails[0],departure:state.records[state.tails[0].flightKey]?.groundPreview,forecast:forecastStandRelease(ctx,inspect(state),{aircraftId:1,airportId:airport.id,stand},inbound,stand,now,standReleaseArrivalETA(r,now,airport),b,vehicles(state))}));assert.equal(a.releaseForecast?.aircraftId,1);
 r.arrivalStand=a;
 assert.equal(reserveArrivalStand(ctx,inspect(state),competitor,other,now,b,vehicles(state),"Early arrival planning",null,probe).status,"Pending");
 const ownerKey=state.tails[0].flightKey;
 let observed=false;
 for(let at=f.start+540*MIN;at<=f.start+545*MIN;at+=1000){
  state=advanceLiveProgressiveDay(state,at,f.ctx);
  const vs=vehicles(state),owner=vs[0];
  if(state.records[ownerKey].actual.OUT==null||!owner)continue;
  if(!liveShapesConflict([liveShape({...stand.position,heading:stand.heading},inbound.modelId,airport)],[liveShape(owner.pose,owner.modelId,airport)]))continue;
  assert.equal(arrivalStandPool(ctx,inspect(state),inbound,r,at,b,vs).pick([stand]),null);
  observed=true;break;
 }
 assert.ok(observed,"Actual pushback OUT with stand still physically obstructed was not exercised");
 const clear=advanceLiveProgressiveDay(state,f.start+555*MIN,f.ctx),at=clear.cursor;
 assert.ok(clear.records[ownerKey].actual.OFF!=null,"Expected actual takeoff after normal departure");
 const confirmed=reserveArrivalStand(ctx,inspect(clear),inbound,r,at,b,vehicles(clear),"Approach",null,probe);
 assert.equal(confirmed.status,"Reserved");assert.equal(confirmed.assignedAt,now);assert.equal(confirmed.releaseForecast,undefined);
 assert.equal(r.actual.IN,undefined);assert.equal(r.actual.ON,undefined);
});

test("MMMX exact Gate 67 conditional release diagnostic preserves actual owner and evaluates the entire pre-departure window",()=>{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const f=createXpEnduranceScenario(...raw,{homeStandId:"xp-stand/57"});
 const airport=f.scenario.mappedAirports[0],stand=f.ctx.environmentAt(f.start).stands[airport.id][0];
 assert.equal(stand.id,"xp-stand/57");assert.equal(stand.label,"T2 Gate 67");
 const ctx={...f.ctx,profile:{...f.ctx.profile,fleet:[1,2,3].map(id=>({...f.ctx.profile.fleet[0],id}))}};
 const inbound={id:2,modelId:"777-300er",airportId:null,phase:"Airborne",flightKey:"probe-inbound"},route=ctx.profile.routes.find(r=>r.destination.id===airport.id);
 const b=runwayBarriers(ctx.data,airport);
 let state=f.initial,accepted=null;
 const evidence=[];
 for(const minute of [280,285,287,290,295,299]){
  const at=f.start+minute*MIN;state=advanceLiveProgressiveDay(state,at,f.ctx);
  const t=state.tails[0],owner=state.records[t.flightKey],g=owner?.groundPreview,parked=state.parkedStands[t.id],pose=g?.pose??(parked&&{...parked.position,heading:parked.heading,groundSpeedKt:0});
  const r={aircraftId:2,routeId:route.id,originId:route.origin.id,destinationId:airport.id,scheduled:at-40*MIN,estimatedArrival:at+30*MIN,actual:{OUT:at-40*MIN,OFF:at-35*MIN},groundPreview:{pose:{...offset(airport,50,160),heading:230,groundSpeedKt:360,altitudeFt:25000,airborne:true},center:{remainingNm:160,stage:"Cruise"}}};
  const snapshot={...state,tails:[...state.tails,inbound],records:{...state.records,"probe-inbound":r}};
  const vehicles=pose?[{id:t.id,modelId:t.modelId,pose}]:[];
  const eta=standReleaseArrivalETA(r,at,airport),diagnostics=[];
  const release=forecastStandRelease(ctx,snapshot,{aircraftId:1,airportId:airport.id,stand},inbound,stand,at,eta,b,vehicles,x=>diagnostics.push(x));
  const runways=airportRunwayCandidates(airport,230,"arrival",ctx.environmentAt(at),ctx.profile,inbound.modelId),probe=createArrivalPlanProbe(ctx,inbound,r,at,b,runways);
  const plan=probe(stand),reservation=reserveArrivalStand(ctx,snapshot,inbound,r,at,b,vehicles,"Early arrival planning",null,probe);
  if(reservation.status==="Reserved"&&!accepted)accepted={r:{...r,arrivalStand:reservation},at,probe};
  evidence.push({minute,phase:t.phase,scheduled:owner?.scheduled,readyAt:t.readyAt,taskEnd:Math.max(...t.tasks.map(x=>x.end)),stage:g?.stage,reason:g?.reason,eta,release,diagnostics,arrivalPlan:plan?{runwayEnd:plan.runwayEnd,exitRef:plan.exitRef}:null,reservation:reservation.status});
  assert.equal(state.parkedStands[1].id,stand.id);assert.equal(owner.actual.OUT,undefined);
  assert.equal(arrivalStandPool(ctx,snapshot,inbound,r,at,b,vehicles).pick([stand]),null);
 }
 console.log("GATE67_FORECAST "+JSON.stringify(evidence));
 assert.ok(evidence.every(e=>e.release||e.diagnostics.length),"Every rejected forecast must expose a diagnostic reason");
 assert.ok(accepted,"Expected a verified conditional Gate 67 reservation before departure");
 assert.equal(accepted.r.arrivalStand.releaseForecast.releaseStage,"Onward taxi to first hold");
 const assignedAt=accepted.r.arrivalStand.assignedAt,initialForecast=accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,ownerKey=state.tails[0].flightKey;
 const continuity=[];let lastStage=null,lastCheck=-Infinity,negativeChecked=false;
 let obstructed=false,clearAt=null,vs=[];
 for(let at=f.start+300*MIN;at<=f.start+315*MIN;at+=1000){
  state=advanceLiveProgressiveDay(state,at,f.ctx);
  const t=state.tails[0],g=state.records[ownerKey].groundPreview,pose=t.airportId===airport.id?g?.pose:null;
  if(state.records[ownerKey].actual.OUT==null)continue;
  const m=g?.motion,active=m&&!m.complete&&["Pushback","Taxi route ready","Taxi-out"].includes(g.stage)&&g.tugService?.stage!=="Coupling tug";
  vs=pose?[{id:1,modelId:t.modelId,pose,...(active?{path:liveGroundPreviewPath(t,g),s:m.s,v:m.v,end:m.end}:{})}]:[];
  const snapshot={...state,tails:[...state.tails,inbound],records:{...state.records,"probe-inbound":accepted.r}};
  if(pose&&liveShapesConflict([liveShape({...stand.position,heading:stand.heading},inbound.modelId,airport)],[liveShape(pose,t.modelId,airport)])){
   assert.equal(arrivalStandPool(ctx,snapshot,inbound,accepted.r,at,b,vs).pick([stand]),null);obstructed=true;
   const stage=g.stage+":"+(g.tugService?.stage??"");
   if(at-lastCheck>=30000||stage!==lastStage){
    const before=JSON.stringify(snapshot);
    const next=reserveArrivalStand(ctx,snapshot,inbound,accepted.r,at,b,vs,"Approach",null,accepted.probe);
    assert.equal(next.status,"Reserved",JSON.stringify({stage,at,reason:next.reason,owner:g.reason,blocker:g.blocker,motion:g.motion,tug:g.tugService}));
    assert.equal(next.assignedAt,assignedAt);assert.equal(next.releaseForecast?.aircraftId,1);assert.equal(next.releaseForecast?.moving,true);assert.equal(next.releaseForecast?.checkedAt,at);
    assert.equal(JSON.stringify(snapshot),before,"Forecast must be read only");
    if(!negativeChecked){
     const delayed=structuredClone(snapshot);delayed.records[ownerKey].groundPreview.blocker=999;
     assert.equal(reserveArrivalStand(ctx,delayed,inbound,accepted.r,at,b,vs,"Approach",null,accepted.probe).status,"Pending");
     const missing=reserveArrivalStand(ctx,snapshot,inbound,accepted.r,at,b,[],"Approach",null,accepted.probe);
     assert.equal(missing.status,"Pending","Missing owner pose cannot confirm vacancy");
     const late={...accepted.r,estimatedArrival:at+60000};
     assert.equal(reserveArrivalStand(ctx,snapshot,inbound,late,at,b,vs,"Approach",null,accepted.probe).status,"Pending");
     const restored=structuredClone(snapshot);
     assert.deepEqual(reserveArrivalStand(ctx,restored,inbound,restored.records["probe-inbound"],at,b,vs,"Approach",null,accepted.probe),next);
     negativeChecked=true;
    }
    continuity.push({at,stage,predictedAt:next.releaseForecast.estimatedReleaseAt,s:g.motion.s,v:g.motion.v});
    accepted.r.arrivalStand=next;lastStage=stage;lastCheck=at;
   }
   continue;
  }
  if(obstructed&&arrivalStandPool(ctx,snapshot,inbound,accepted.r,at,b,vs).pick([stand])){clearAt=at;break;}
 }
 assert.ok(obstructed&&clearAt!==null,"Actual departure must physically clear Gate 67");
 assert.ok(clearAt<=initialForecast,"Actual vacancy later than initial conservative forecast");
 assert.ok(continuity.some(x=>x.stage.startsWith("Pushback"))&&continuity.some(x=>x.stage.startsWith("Taxi-out")),"Must retain claim through actual pushback and taxi-out");
 assert.ok(continuity.some(x=>x.stage.includes("Disconnecting tug")),"Must exercise tug disconnect");
 console.log("GATE67_CONTINUITY "+JSON.stringify(continuity));
 const snapshot={...state,tails:[...state.tails,inbound],records:{...state.records,"probe-inbound":accepted.r}};
 const confirmed=reserveArrivalStand(ctx,snapshot,inbound,accepted.r,clearAt,b,vs,"Approach",null,accepted.probe);
 assert.equal(confirmed.status,"Reserved");assert.equal(confirmed.assignedAt,assignedAt);assert.equal(confirmed.releaseForecast,undefined);
 console.log("GATE67_ACTUAL_RELEASE "+JSON.stringify({assignedAt,predictedAt:accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,actualClearAt:clearAt,out:state.records[ownerKey].actual.OUT,stage:state.records[ownerKey].groundPreview?.stage}));
});

import {createXpMixedEnduranceScenario} from "../src/xpEnduranceScenario.js";
import {liveGroundPreviewPath} from "../src/liveGroundPreviewPath.js";
test("MMMX exact Gate 57A B789 forecast and actual vacancy in shared two-tail traffic",()=>{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const f=createXpMixedEnduranceScenario(...raw),airport=f.scenario.mappedAirports[0],modelId="787-9";
 const stand=f.ctx.environmentAt(f.start).stands[airport.id].find(s=>s.id==="xp-stand/46");
 assert.ok(stand);assert.equal(stand.label,"T2 Gate 57A");
 const ownerId=2,inbound={id:3,modelId,airportId:null,phase:"Airborne",flightKey:"probe-inbound"},competitor={...inbound,id:4,flightKey:"probe-competitor"};
 const ctx={...f.ctx,profile:{...f.ctx.profile,fleet:[...f.ctx.profile.fleet,...[3,4].map(id=>({...f.ctx.profile.fleet[1],id}))]}};
 const route=ctx.profile.routes.find(r=>r.destination.id===airport.id&&r.modelIds.includes(modelId)),b=runwayBarriers(ctx.data,airport);
 const vehicles=s=>s.tails.filter(t=>t.airportId===airport.id).flatMap(t=>{
  const g=s.records[t.flightKey]?.groundPreview,p=s.parkedStands[t.id],pose=g?.pose??(p&&{...p.position,heading:p.heading,groundSpeedKt:0});
  if(!pose)return [];
  const m=g?.motion,active=m&&!m.complete&&["Pushback","Taxi-out","Taxi-in"].includes(g.stage);
  return [{id:t.id,modelId:t.modelId,pose,...(active?{path:liveGroundPreviewPath(t,g),s:m.s,v:m.v,end:m.end}:{})}];
 });
 const snapshot=(s,r)=>({...s,tails:[...s.tails,inbound,competitor],records:{...s.records,"probe-inbound":r,"probe-competitor":{...r,aircraftId:4,arrivalStand:undefined}}});
 let state=f.initial,accepted=null;
 const evidence=[];
 for(const minute of [285,290,292,295,300,302,304]){
  const at=f.start+minute*MIN;state=advanceLiveProgressiveDay(state,at,f.ctx);
  const t=state.tails.find(x=>x.id===ownerId),owner=state.records[t.flightKey];
  assert.equal(state.parkedStands[ownerId].id,stand.id);assert.equal(owner.actual.OUT,undefined);
  const r={aircraftId:3,routeId:route.id,originId:route.origin.id,destinationId:airport.id,scheduled:at-40*MIN,estimatedArrival:at+30*MIN,actual:{OUT:at-40*MIN,OFF:at-35*MIN},groundPreview:{pose:{...offset(airport,50,160),heading:230,groundSpeedKt:360,altitudeFt:25000,airborne:true},center:{remainingNm:160,stage:"Cruise"}}};
  const vs=vehicles(state),s=snapshot(state,r),eta=standReleaseArrivalETA(r,at,airport),diagnostics=[];
  const release=forecastStandRelease(ctx,s,{aircraftId:ownerId,airportId:airport.id,stand},inbound,stand,at,eta,b,vs,x=>diagnostics.push(x));
  const runways=airportRunwayCandidates(airport,230,"arrival",ctx.environmentAt(at),ctx.profile,modelId),probe=createArrivalPlanProbe(ctx,inbound,r,at,b,runways);
  const plan=probe(stand),reservation=reserveArrivalStand(ctx,s,inbound,r,at,b,vs,"Early arrival planning",null,probe);
  if(reservation.status==="Reserved"&&!accepted){
   assert.equal(reservation.stand.id,stand.id);assert.equal(reservation.releaseForecast?.aircraftId,ownerId);
   accepted={r:{...r,arrivalStand:reservation},probe,at};
   const shared=snapshot(state,accepted.r);
   const rival=reserveArrivalStand(ctx,shared,competitor,shared.records["probe-competitor"],at,b,vs,"Early arrival planning",null,probe);
   assert.equal(rival.status,"Pending","Second inbound must not claim same exact stand");
  }
  evidence.push({minute,phase:t.phase,neighborPhase:state.tails[0].phase,release,diagnostics,arrivalPlan:plan?{runwayEnd:plan.runwayEnd,exitRef:plan.exitRef}:null,reservation:reservation.status});
  assert.equal(arrivalStandPool(ctx,s,inbound,r,at,b,vs).pick([stand]),null);
 }
 console.log("GATE57A_FORECAST "+JSON.stringify(evidence));
 assert.ok(accepted,"Expected a verified conditional Gate 57A reservation before departure");
 const ownerKey=state.tails.find(x=>x.id===ownerId).flightKey;
 let obstructed=false,clearAt=null,vs=[];
 for(let at=f.start+305*MIN;at<=f.start+320*MIN;at+=1000){
  state=advanceLiveProgressiveDay(state,at,f.ctx);
  if(state.records[ownerKey].actual.OUT==null)continue;
  vs=vehicles(state);
  const owner=vs.find(v=>v.id===ownerId),s=snapshot(state,accepted.r);
  if(owner&&liveShapesConflict([liveShape({...stand.position,heading:stand.heading},modelId,airport)],[liveShape(owner.pose,modelId,airport)])){
   assert.equal(arrivalStandPool(ctx,s,inbound,accepted.r,at,b,vs).pick([stand]),null);obstructed=true;continue;
  }
  if(obstructed&&arrivalStandPool(ctx,s,inbound,accepted.r,at,b,vs).pick([stand])){clearAt=at;break;}
 }
 assert.ok(obstructed&&clearAt!==null,"Actual B789 departure must physically clear Gate 57A");
 assert.ok(clearAt<=accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,"Actual vacancy later than conservative forecast");
 const confirmed=reserveArrivalStand(ctx,snapshot(state,accepted.r),inbound,accepted.r,clearAt,b,vs,"Approach",null,accepted.probe);
 assert.equal(confirmed.status,"Reserved");assert.equal(confirmed.assignedAt,accepted.at);assert.equal(confirmed.releaseForecast,undefined);assert.equal(accepted.r.actual.ON,undefined);assert.equal(accepted.r.actual.IN,undefined);
 console.log("GATE57A_ACTUAL_RELEASE "+JSON.stringify({assignedAt:accepted.at,predictedAt:accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,actualClearAt:clearAt,out:state.records[ownerKey].actual.OUT,stage:state.records[ownerKey].groundPreview?.stage}));
});

for(const gate of [10,11,12,13])test("MMMX exact T1 Gate "+gate+" A320 conditional vacancy and actual return in shared three-tail traffic",()=>{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const standId="xp-stand/"+gate,modelId="a320-200";
 let f;
 try{f=createXpMixedEnduranceScenario(...raw,{modelIds:["777-300er","787-9",modelId],a320HomeStandId:standId});}
 catch(e){console.log("T1_GATE_PREFLIGHT "+JSON.stringify({gate,error:e.message,preflight:e.preflight}));throw e;}
 const airport=f.scenario.mappedAirports[0],stand=f.ctx.environmentAt(f.start).stands[airport.id].find(s=>s.id===standId);
 assert.ok(stand);assert.equal(stand.label,"T1 Gate "+gate);
 const ownerId=3,inbound={id:4,modelId,airportId:null,phase:"Airborne",flightKey:"probe-inbound"},competitor={...inbound,id:5,flightKey:"probe-competitor"};
 const ctx={...f.ctx,profile:{...f.ctx.profile,fleet:[...f.ctx.profile.fleet,...[4,5].map(id=>({...f.ctx.profile.fleet[2],id}))]}};
 const route=ctx.profile.routes.find(r=>r.destination.id===airport.id&&r.modelIds.includes(modelId)),b=runwayBarriers(ctx.data,airport);
 const vehicles=s=>s.tails.filter(t=>t.airportId===airport.id).flatMap(t=>{
  const g=s.records[t.flightKey]?.groundPreview,p=s.parkedStands[t.id],pose=g?.pose??(p&&{...p.position,heading:p.heading,groundSpeedKt:0});
  if(!pose)return [];
  const m=g?.motion,active=m&&!m.complete&&["Pushback","Taxi-out","Taxi-in"].includes(g.stage);
  return [{id:t.id,modelId:t.modelId,pose,...(active?{path:liveGroundPreviewPath(t,g),s:m.s,v:m.v,end:m.end}:{})}];
 });
 const snapshot=(s,r)=>({...s,tails:[...s.tails,inbound,competitor],records:{...s.records,"probe-inbound":r,"probe-competitor":{...r,aircraftId:5,arrivalStand:undefined}}});
 let state=f.initial,accepted=null;
 const evidence=[];
 for(const minute of [290,295,297,300,305,307,309]){
  const at=f.start+minute*MIN;state=advanceLiveProgressiveDay(state,at,f.ctx);
  const t=state.tails.find(x=>x.id===ownerId),owner=state.records[t.flightKey];
  assert.equal(state.parkedStands[ownerId].id,standId);assert.equal(owner.actual.OUT,undefined);
  const r={aircraftId:4,routeId:route.id,originId:route.origin.id,destinationId:airport.id,scheduled:at-40*MIN,estimatedArrival:at+30*MIN,actual:{OUT:at-40*MIN,OFF:at-35*MIN},groundPreview:{pose:{...offset(airport,50,160),heading:230,groundSpeedKt:360,altitudeFt:25000,airborne:true},center:{remainingNm:160,stage:"Cruise"}}};
  const vs=vehicles(state),s=snapshot(state,r),eta=standReleaseArrivalETA(r,at,airport),diagnostics=[];
  const release=forecastStandRelease(ctx,s,{aircraftId:ownerId,airportId:airport.id,stand},inbound,stand,at,eta,b,vs,x=>diagnostics.push(x));
  const runways=airportRunwayCandidates(airport,230,"arrival",ctx.environmentAt(at),ctx.profile,modelId),probe=createArrivalPlanProbe(ctx,inbound,r,at,b,runways);
  const plan=probe(stand),reservation=reserveArrivalStand(ctx,s,inbound,r,at,b,vs,"Early arrival planning",null,probe);
  if(reservation.status==="Reserved"&&!accepted){
   assert.equal(reservation.stand.id,standId);assert.equal(reservation.releaseForecast?.aircraftId,ownerId);
   accepted={r:{...r,arrivalStand:reservation},probe,at};
   const shared=snapshot(state,accepted.r);
   assert.equal(reserveArrivalStand(ctx,shared,competitor,shared.records["probe-competitor"],at,b,vs,"Early arrival planning",null,probe).status,"Pending");
  }
  evidence.push({minute,phase:t.phase,neighborPhases:state.tails.slice(0,2).map(x=>x.phase),release,diagnostics,arrivalPlan:plan?{runwayEnd:plan.runwayEnd,exitRef:plan.exitRef,taxiDistanceM:plan.taxiDistanceM}:null,reservation:reservation.status});
  assert.equal(arrivalStandPool(ctx,s,inbound,r,at,b,vs).pick([stand]),null);
 }
 console.log("T1_GATE_FORECAST "+JSON.stringify({gate,evidence}));
 assert.ok(accepted,"Expected a verified conditional Gate "+gate+" reservation before departure");
 const ownerKey=state.tails.find(x=>x.id===ownerId).flightKey;
 let obstructed=false,clearAt=null,vs=[];
 for(let at=f.start+310*MIN;at<=f.start+325*MIN;at+=1000){
  state=advanceLiveProgressiveDay(state,at,f.ctx);
  if(state.records[ownerKey].actual.OUT==null)continue;
  vs=vehicles(state);
  const owner=vs.find(v=>v.id===ownerId),s=snapshot(state,accepted.r);
  if(owner&&liveShapesConflict([liveShape({...stand.position,heading:stand.heading},modelId,airport)],[liveShape(owner.pose,modelId,airport)])){
   assert.equal(arrivalStandPool(ctx,s,inbound,accepted.r,at,b,vs).pick([stand]),null);obstructed=true;continue;
  }
  if(obstructed&&arrivalStandPool(ctx,s,inbound,accepted.r,at,b,vs).pick([stand])){clearAt=at;break;}
 }
 assert.ok(obstructed&&clearAt!==null,"Actual A320 departure must physically clear Gate "+gate);
 assert.ok(clearAt<=accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,"Actual vacancy later than conservative forecast");
 const confirmed=reserveArrivalStand(ctx,snapshot(state,accepted.r),inbound,accepted.r,clearAt,b,vs,"Approach",null,accepted.probe);
 assert.equal(confirmed.status,"Reserved");assert.equal(confirmed.assignedAt,accepted.at);assert.equal(confirmed.releaseForecast,undefined);assert.equal(accepted.r.actual.ON,undefined);assert.equal(accepted.r.actual.IN,undefined);
 console.log("T1_GATE_RELEASE "+JSON.stringify({gate,assignedAt:accepted.at,predictedAt:accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,actualClearAt:clearAt,out:state.records[ownerKey].actual.OUT,stage:state.records[ownerKey].groundPreview?.stage}));
 // Actual first round trip, same exact gate. No inbound probe inserted into live state.
 state=advanceLiveProgressiveDay(state,f.start+700*MIN,f.ctx);
 const legs=Object.values(state.records).filter(r=>r.aircraftId===ownerId).sort((a,b)=>a.scheduled-b.scheduled).slice(0,2);
 console.log("T1_GATE_ROTATION "+JSON.stringify({gate,legs:legs.map(r=>({actual:r.actual,stand:r.arrivalStand?.stand?.id,runway:r.groundPreview?.landing?.plan?.ident,exit:r.groundPreview?.landing?.rolloutDecision?.exitRef,reason:r.groundPreview?.reason??r.groundPreview?.towerWait,stage:r.groundPreview?.stage}))}));
 assert.equal(legs.length,2);
 for(const leg of legs){const a=leg.actual;assert.ok([a.OUT,a.OFF,a.ON,a.IN].every(Number.isFinite)&&a.OUT<a.OFF&&a.OFF<a.ON&&a.ON<a.IN,"Actual ordered round-trip milestones required");}
 assert.ok(legs[1].actual.OUT>legs[0].actual.IN);
 assert.equal(legs[1].arrivalStand.stand.id,standId);
});
