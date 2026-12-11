import test from "node:test";
import assert from "node:assert/strict";
import {beginDeparture,stepDeparture,departureHeadingError,departureTurnRate,departureTurnProfile,DEPARTURE_TURN_AGL_FT,DEPARTURE_NEAR_DEST_NM} from "../src/progressiveDeparture.js";
import {distance,bearing,offset} from "../src/runwayPlanning.js";
const pose={lat:48.69,lng:9.22,heading:90,groundSpeedKt:145,altitudeFt:2200,aglFt:1000,airborne:true};
const advance=(d,p,id,at)=>stepDeparture(d,p,id,at);
test("Departure starts at the exact Tower handoff, then continuously climbs and accelerates",()=>{
 const d=beginDeparture(pose,"a320neo",1000);
 assert.deepEqual(d.initialPose,pose);assert.equal(d.targetAltitudeFt,10000);
 assert.deepEqual(advance(d,pose,"a320neo",1000),{departure:d,pose});
 const n=advance(d,pose,"a320neo",2000);
 assert.ok(n.pose.altitudeFt>pose.altitudeFt);assert.ok(n.pose.groundSpeedKt>145&&n.pose.groundSpeedKt<=146.5);
 assert.ok(Math.abs(distance(pose,n.pose)*3600-(145+n.pose.groundSpeedKt)/2)<1e-5);
 assert.equal(n.pose.heading,pose.heading);assert.equal(n.pose.aglFt,n.pose.altitudeFt-1200);assert.ok(Number.isFinite(n.pose.iasKt));
 assert.equal(d.lastAt,1000);assert.equal(pose.altitudeFt,2200);
});
test("climb is aircraft-dependent, bounded by its target and deterministic across JSON checkpoints",()=>{
 const run=(modelId,stop,initial)=>{let {departure,pose:p}=initial||{departure:beginDeparture(pose,modelId,0),pose};for(let at=departure.lastAt+1000;at<=stop&&departure.stage==="Climb";at+=1000)({departure,pose:p}=advance(departure,p,modelId,at));return {departure,pose:p};};
 const narrow=run("a320neo",60000),heavy=run("a380-800",60000);
 assert.ok(narrow.pose.altitudeFt>heavy.pose.altitudeFt);
 const uninterrupted=run("a320neo",600000),restored=run("a320neo",600000,JSON.parse(JSON.stringify(narrow)));
 assert.deepEqual(restored,uninterrupted);assert.equal(uninterrupted.departure.stage,"Complete");
 assert.equal(uninterrupted.pose.altitudeFt,10000);assert.ok(uninterrupted.departure.completedAt>0);
 assert.deepEqual(advance(uninterrupted.departure,uninterrupted.pose,"a320neo",601000),uninterrupted);
});
test("reject non-airborne or invalid handoffs and skipped active motion ticks",()=>{
 assert.throws(()=>beginDeparture({...pose,airborne:false},"a320neo",0));
 assert.throws(()=>beginDeparture({...pose,aglFt:999},"a320neo",0));
 assert.throws(()=>beginDeparture(pose,"unknown",0));
 assert.throws(()=>advance(beginDeparture(pose,"a320neo",0),pose,"a320neo",2000));
});

test("runway heading is maintained below the turn floor, then the turn is continuous and route directed",()=>{
 const dest=offset(pose,0,100),d=beginDeparture(pose,"a320neo",0,dest);
 let p=pose,s=d,turned=false;
 for(let at=1000;at<=180000&&s.stage==="Climb";at+=1000){
  const before=p,old=s;({pose:p,departure:s}=advance(s,p,"a320neo",at));
  const delta=departureHeadingError(before.heading,p.heading);
  if(before.aglFt<DEPARTURE_TURN_AGL_FT)assert.equal(delta,0);
  else if(Math.abs(delta)>1e-8){turned=true;assert.ok(Math.abs(delta)<=departureTurnRate((before.groundSpeedKt+p.groundSpeedKt)/2,25)+1e-8);}
  assert.ok(Math.abs(p.groundSpeedKt-before.groundSpeedKt)<=1.5+1e-8);
  assert.ok(Math.abs(distance(before,p)*3600-(before.groundSpeedKt+p.groundSpeedKt)/2)<1e-5);
  assert.ok(p.altitudeFt>=before.altitudeFt);
  assert.equal(s.startedAt,old.startedAt);
 }
 assert.ok(turned);assert.ok(Math.abs(departureHeadingError(p.heading,bearing(p,dest)))<2);
 assert.ok(distance(p,dest)<distance(pose,dest));
});
test("heading wrap takes the shortest turn, without overshoot; heavy turn is shallower",()=>{
 for(const [from,to,sign] of [[359,1,1],[1,359,-1],[90,270,-1]]){
  const start={...pose,heading:from,aglFt:2000,altitudeFt:3200},dest=offset(start,to,100);
  const a=advance(beginDeparture(start,"a320neo",0,dest),start,"a320neo",1000);
  const delta=departureHeadingError(from,a.pose.heading);
  assert.equal(Math.sign(delta),sign);assert.ok(Math.abs(delta)<=Math.abs(departureHeadingError(from,bearing(start,dest)))+1e-8);
  assert.ok(a.pose.heading>=0&&a.pose.heading<360);
 }
 assert.ok(departureTurnProfile("a380-800").bankDeg<departureTurnProfile("a320neo").bankDeg);
 assert.ok(departureTurnRate(200,20)<departureTurnRate(200,25));
 assert.ok(departureTurnRate(250,25)<departureTurnRate(150,25));
});
test("turn speed target is model-specific and speed changes remain bounded",()=>{
 const start={...pose,heading:90,aglFt:4000,altitudeFt:5200,groundSpeedKt:245},dest=offset(start,0,100);
 const n=advance(beginDeparture(start,"a320neo",0,dest),start,"a320neo",1000);
 assert.ok(n.pose.groundSpeedKt<245&&n.pose.groundSpeedKt>=243.5);
 const h=advance(beginDeparture(start,"a380-800",0,dest),start,"a380-800",1000);
 assert.ok(h.pose.groundSpeedKt>=n.pose.groundSpeedKt);
});
test("near destination ends only this preview, preserves real position and avoids a direct-to reversal",()=>{
 const start={...pose,heading:90,aglFt:2000,altitudeFt:3200},dest=offset(start,90,DEPARTURE_NEAR_DEST_NM+.02);
 const d=beginDeparture(start,"a320neo",0,dest),n=advance(d,start,"a320neo",1000);
 assert.equal(n.departure.stage,"Complete");assert.equal(n.departure.completionReason,"Destination vicinity");
 assert.ok(distance(n.pose,dest)<DEPARTURE_NEAR_DEST_NM&&distance(n.pose,dest)>4.9);
 assert.ok(n.pose.altitudeFt<10000);assert.equal(n.pose.airborne,true);
 assert.deepEqual(advance(n.departure,n.pose,"a320neo",2000),n);
});
test("route-guided turn survives JSON replay with identical heading, pose and terminal state",()=>{
 const start={...pose,heading:90},dest=offset(start,270,100);
 const run=(s,p,until)=>{for(let at=s.lastAt+1000;at<=until&&s.stage==="Climb";at+=1000)({departure:s,pose:p}=advance(s,p,"a320neo",at));return {departure:s,pose:p};};
 const d=beginDeparture(start,"a320neo",0,dest),part=run(d,start,60000),replay=JSON.parse(JSON.stringify(part));
 assert.deepEqual(run(replay.departure,replay.pose,600000),run(d,start,600000));
 assert.throws(()=>beginDeparture(start,"a320neo",0,{lat:99,lng:0}));
});

import {tasToCas} from "../src/flightPerformance.js";
test("POE Departure holds handoff IAS until 1500ft AGL, then increases it smoothly",()=>{
 let p=pose,d=beginDeparture(p,"a320neo",0);
 const initial=tasToCas(p.groundSpeedKt,p.altitudeFt);let accelerated=false;
 for(let at=1000;at<150000;at+=1000){
  const prev=p;({departure:d,pose:p}=stepDeparture(d,p,"a320neo",at));
  if(p.aglFt<=1500)assert.ok(Math.abs(p.iasKt-initial)<1e-6);
  if(p.aglFt>1600&&p.iasKt>initial+1)accelerated=true;
  assert.ok(Math.abs(p.groundSpeedKt-prev.groundSpeedKt)<=1.5+1e-8);
  if(d.stage==="Complete")break;
 }
 assert.ok(accelerated);
});
