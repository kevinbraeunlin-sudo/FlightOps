import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance} from "../src/runwayPlanning.js";
import {casToTas} from "../src/flightPerformance.js";
import {landingPlan,beginLanding,stepLanding,landingActive,landingOwners,canReserveLanding} from "../src/progressiveLanding.js";
import {advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
const threshold={lat:48.69,lng:9.22},opposite=offset(threshold,90,1.8),dest={id:2,icao:"TEST",...threshold,elevationFt:1000};
const runway={ident:"09",threshold,opposite,heading:90,lengthFt:10900};
const pose={...offset(threshold,270,7.5),heading:90,groundSpeedKt:casToTas(180,3500),altitudeFt:3500,aglFt:2500,airborne:true};
const handoff={status:"Awaiting Tower landing",at:0,flightKey:"1:0",routeId:1,modelId:"a320neo",actualOff:-1000,pose,destinationId:2,runway,fieldFt:1000};
const plan=landingPlan(handoff,"a320neo");
function run(l,p,until){let touches=0;for(let at=l.lastAt+1000;at<=until&&landingActive(l);at+=1000){const prev=p,n=stepLanding(l,p,at);l=n.landing;p=n.pose;assert.ok(distance(prev,p)*1852<160);if(n.touchdown)touches++;}return {landing:l,pose:p,touches};}
test("landing follows actual pose, records one touchdown, brakes and retains physical runway",()=>{
 assert.ok(plan);const l=beginLanding(handoff,plan,0);
 assert.deepEqual(l.initialPose,pose);assert.deepEqual(stepLanding(l,pose,0),{landing:l,pose});
 const end=run(l,pose,600000);
 assert.equal(end.landing.stage,"Awaiting runway exit",JSON.stringify(end.landing));assert.equal(end.touches,1);assert.equal(end.pose.groundSpeedKt,0);assert.equal(end.pose.altitudeFt,1000);assert.equal(end.pose.airborne,false);assert.ok(end.landing.stoppedAt>end.landing.touchdownAt);
 const state={records:{x:{aircraftId:1,groundPreview:{landing:end.landing}}}};
 assert.equal(landingOwners(state,2).length,1);assert.equal(landingOwners(state,3).length,0);assert.equal(canReserveLanding(plan,2,landingOwners(state,2)),false);
 const mid=run(l,pose,60000),replay=run(JSON.parse(JSON.stringify(mid.landing)),mid.pose,600000);assert.deepEqual(replay.landing,end.landing);assert.deepEqual(replay.pose,end.pose);
});
test("short runway cannot receive a landing reservation",()=>{
 const short={...handoff,runway:{...runway,lengthFt:1000,opposite:offset(threshold,90,.16)}};
 assert.equal(landingPlan(short,"a320neo"),null);
});
test("unstable touchdown initiates moving missed approach, without ON",()=>{
 const bad={...pose,...offset(threshold,90,.45),altitudeFt:1800,aglFt:800};
 const l=beginLanding({...handoff,pose:bad},plan,0),n=stepLanding(l,bad,1000);
 assert.equal(n.landing.stage,"Go-around");assert.equal(n.touchdown,undefined);assert.equal(n.pose.airborne,true);
 const next=stepLanding(n.landing,n.pose,2000);assert.ok(next.pose.altitudeFt>n.pose.altitudeFt);
});
test("live Tower integrates actual ON exactly once; no runway-vacated or IN fabricated",()=>{
 const home={id:1,lat:48,lng:9,elevationFt:1000},key="1:0",l=beginLanding(handoff,plan,0);
 const state={version:1,cursor:0,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId:"a320neo",airportId:null,phase:"Airborne",phaseAt:0,flightKey:key}],records:{[key]:{aircraftId:1,routeId:1,originId:1,destinationId:2,actual:{OUT:-2000,OFF:-1000},groundPreview:{live:true,stage:"Tower final",pose,approach:{stage:"Complete"},landingHandoff:handoff,landing:l}}}};
 const ctx={profile:{homebase:home,routes:[{id:1,origin:home,destination:dest}]},data:{features:[]},environmentAt:at=>({wall:at,runways:{},winds:{}})};
 const end=advanceLiveProgressiveDay(state,600000,ctx),r=end.records[key];
 assert.equal(end.tails[0].phase,"Landing");assert.equal(end.tails[0].airportId,2);assert.equal(r.actual.ON,r.groundPreview.landing.touchdownAt);assert.equal(r.actual.IN,undefined);assert.equal(r.actual.OFF,-1000);
 assert.equal(r.groundPreview.landing.stage,"Awaiting runway exit");
 const mid=advanceLiveProgressiveDay(state,60000,ctx);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),600000,ctx),end);
});

import {towerCanLineUp,towerTakeoffWait} from "../src/progressiveTower.js";
test("local Tower rejects line-up and takeoff while landing owns same physical runway",()=>{
 const o={id:1,key:"09/27",ident:"09",stage:"Landing final",shapes:[]};
 const departure={key:o.key,ident:o.ident,heading:90,start:threshold,lineShapes:[],readyShapes:[],shapes:[]};
 assert.equal(towerCanLineUp(departure,[o],[],2,dest),false);
 assert.equal(towerTakeoffWait(departure,[o],[],2,dest,0,0),"Preceding runway traffic");
});

test("runway condition affects landing reservation and is snapshotted for rollout",()=>{
 const short={...handoff,runway:{...handoff.runway,lengthFt:2300/.3048,opposite:offset(threshold,90,2300/1852)}};
 const d=landingPlan(short,"a320neo",null,[],"Dry"),s=landingPlan(short,"a320neo",null,[],"Snow");
 assert.ok(d);assert.equal(s,null);
 const wet=landingPlan(handoff,"a320neo",null,[],"Wet");assert.equal(wet.braking.condition,"Wet");assert.ok(wet.stoppingM>plan.stoppingM);
 const l=beginLanding(handoff,wet,0),end=run(l,pose,800000);assert.equal(end.touches,1);assert.equal(end.landing.stage,"Awaiting runway exit");assert.equal(end.landing.stopBrake.profile.condition,"Wet");assert.ok(end.landing.rollM>run(beginLanding(handoff,plan,0),pose,800000).landing.rollM);
});

import {landingConflictOwners} from "../src/progressiveLanding.js";
test("airborne same-direction final is not a physical blocker for landing, but rollout and go-around remain protected",()=>{
 const airborne={id:2,key:plan.key,ident:plan.ident,stage:"Landing final",shapes:[]};
 const rollout={...airborne,id:3,stage:"Landing roll"},opposite={...airborne,id:4,ident:"27"},go={...airborne,id:5,stage:"Go-around"};
 assert.equal(canReserveLanding(plan,1,landingConflictOwners(plan,[airborne])),true);
 for(const owner of [rollout,opposite,go])assert.equal(canReserveLanding(plan,1,landingConflictOwners(plan,[airborne,owner])),false);
});

import {finalSpeedTarget,selectFinalSpeedInstruction,retainFinalSpeedInstruction} from "../src/finalSpeed.js";
test("Tower maintains high speed outside 3 NM then returns to modeled VAPP continuously",()=>{
 let l=beginLanding(handoff,plan,0),p=pose,seenFast=false,seenRelease=false,touched=false;
 for(let at=1000;at<600000&&l.stage==="Final";at+=1000){
  const prev=p,n=stepLanding(l,p,at,{speedIasKt:180,untilNm:3});
  l=n.landing;p=n.pose;assert.ok(Math.abs(p.groundSpeedKt-prev.groundSpeedKt)<=1.5+1e-8);
  if(l.alongNm>3&&l.targetIasKt>175)seenFast=true;
  if(l.alongNm<2.8&&l.stage==="Final"){assert.ok(l.targetIasKt<=plan.vappIasKt);seenRelease=true;}
  if(n.touchdown)touched=true;
 }
 assert.ok(seenFast&&seenRelease&&touched,JSON.stringify(l));
 assert.ok(Math.abs(finalSpeedTarget(145,6,{...pose,groundSpeedKt:casToTas(145,3500)},180,{speedIasKt:180})-145)<1e-8);
 assert.equal(finalSpeedTarget(145,2,pose,170,{speedIasKt:180}),145);
});

test("flexible final speed gates: 200/190/180/170/160 and early model VAPP",()=>{
 const fast={...pose,groundSpeedKt:casToTas(205,3500)};
 for(const [speedIasKt,untilNm] of [[200,8],[190,6],[180,5],[170,4],[160,3]]){
  const cmd=selectFinalSpeedInstruction(145,untilNm+.3,205,speedIasKt);
  assert.deepEqual(cmd,{speedIasKt,untilNm});
  assert.ok(Math.abs(finalSpeedTarget(145,untilNm+.3,fast,180,cmd)-speedIasKt)<1e-8);
  assert.ok(finalSpeedTarget(145,untilNm-.1,fast,180,cmd)<speedIasKt);
 }
 assert.deepEqual(selectFinalSpeedInstruction(145,7,205,150),{speedIasKt:145,untilNm:3});
 assert.equal(selectFinalSpeedInstruction(165,4.5,200,160).speedIasKt,165);
 assert.equal(finalSpeedTarget(145,2.9,fast,180,{speedIasKt:200,untilNm:1}),145);
 const slowed={...pose,groundSpeedKt:casToTas(150,3500)};
 assert.ok(finalSpeedTarget(145,6,slowed,180,{speedIasKt:180,untilNm:5})<=150+1e-8);
 const saved=retainFinalSpeedInstruction({speedIasKt:170,untilNm:4,recoverable:true,leaderId:3});
 assert.equal(saved.recoverable,undefined);assert.equal(saved.leaderId,undefined);assert.equal(saved.untilNm,4);
});
test("Tower executes 180 until 5 then 160 until 3 and touches down continuously",()=>{
 let l=beginLanding(handoff,plan,0),p=pose,seen180=false,seen160=false,seenRelease=false,touched=false;
 for(let at=1000;at<600000&&l.stage==="Final";at+=1000){
  const cmd=(l.alongNm??7.5)>5?{speedIasKt:180,untilNm:5}:{speedIasKt:160,untilNm:3};
  const prev=p,n=stepLanding(l,p,at,cmd);l=n.landing;p=n.pose;
  assert.ok(Math.abs(p.groundSpeedKt-prev.groundSpeedKt)<=1.5+1e-8);
  if(l.alongNm>5.1&&l.targetIasKt>175)seen180=true;
  if(l.alongNm<4.8&&l.alongNm>3.1&&Math.abs(l.targetIasKt-160)<1e-8)seen160=true;
  if(l.alongNm<2.8&&l.stage==="Final"&&l.targetIasKt<=plan.vappIasKt)seenRelease=true;
  if(n.touchdown)touched=true;
 }
 assert.ok(seen180&&seen160&&seenRelease&&touched,JSON.stringify(l));
});

import {finalCoordinates,MISSED_STRAIGHT_NM,rejoinMissedApproach,stepApproach} from "../src/progressiveApproach.js";
test("missed landing keeps runway heading, climbs, then releases beyond five NM without touchdown",()=>{
 let l={...beginLanding(handoff,plan,0),stage:"Go-around",goAroundAt:0},p=pose;
 for(let at=1000;at<600000&&l.stage==="Go-around";at+=1000){
  const before=p,n=stepLanding(l,p,at);l=n.landing;p=n.pose;
  assert.ok(p.altitudeFt>=before.altitudeFt);assert.ok(Math.abs(p.heading-runway.heading)<.01);
  assert.ok(distance(before,p)*1852<160);assert.equal(n.touchdown,undefined);assert.equal(p.airborne,true);
 }
 assert.equal(l.stage,"Missed approach pending");assert.ok(-finalCoordinates(runway,p).alongNm-distance(runway.threshold,runway.opposite)>=MISSED_STRAIGHT_NM-1e-6);
 assert.ok(p.aglFt>=3999);
 const a=rejoinMissedApproach({runway:{...runway,ident:"09L"},fieldFt:1000,modelId:"a320neo",destinationId:2,goAroundCount:1},p,l.lastAt);
 assert.equal(a.stage,"Entry");assert.equal(a.points.side,-1);assert.deepEqual(a.initialPose,p);
 const n=stepApproach(a,p,l.lastAt+1000);assert.ok(distance(n.pose,p)>0);assert.ok(n.pose.airborne);
});
test("Tower missed approach releases runway ownership after passing far end",()=>{
 const l={...beginLanding(handoff,plan,0),stage:"Go-around",goAroundAt:0};
 const state={records:{x:{aircraftId:1,groundPreview:{landing:l,pose}}}};
 assert.equal(landingOwners(state,2).length,1);
 state.records.x.groundPreview.pose={...pose,...offset(runway.opposite,90,1)};
 assert.equal(landingOwners(state,2).length,0);
});

import {landingClearance} from "../src/progressiveLanding.js";
test("landing clearance waits for runway occupancy and preceding final, not released exit taxi route",()=>{
 const l=beginLanding(handoff,plan,0),leaderPose={...pose,...offset(threshold,270,4)};
 const s={records:{leader:{aircraftId:2,groundPreview:{landing:l,pose:leaderPose}}}};
 const intent={id:2,key:plan.key,ident:plan.ident,stage:"Landing final",shapes:[]};
 assert.equal(landingClearance(s,plan,1,pose,[intent]).reason,"Preceding final");
 s.records.leader.groundPreview.landing.stage="Landing roll";
 assert.equal(landingClearance(s,plan,1,pose,[{...intent,stage:"Landing roll"}]).reason,"Runway occupied");
 s.records.leader.groundPreview.landing.stage="Runway clear";
 assert.equal(landingClearance(s,plan,1,pose,[{...intent,key:null,stage:"Exit corridor"}]).granted,true);
});

import {LANDING_DECISION_AGL_FT} from "../src/finalDecision.js";
test("occupied runway delays final clearance until 200 ft AGL, not three miles",()=>{
 let l={...beginLanding(handoff,plan,0),clearance:{granted:false,reason:"Runway occupied"}},p=pose,decision=null;
 for(let at=1000;at<600000&&l.stage==="Final";at+=1000){
  const n=stepLanding(l,p,at);assert.equal(n.touchdown,undefined);
  if(n.landing.stage==="Go-around"){decision=n;assert.ok(p.aglFt>LANDING_DECISION_AGL_FT);break;}
  l=n.landing;p=n.pose;
 }
 assert.ok(decision);assert.ok(decision.pose.aglFt<=200&&decision.pose.aglFt>=180);assert.equal(decision.pose.airborne,true);
 const next=stepLanding(decision.landing,decision.pose,decision.landing.lastAt+1000);
 assert.ok(next.pose.altitudeFt>decision.pose.altitudeFt);
 const allowed={...l,clearance:{granted:true,reason:"Runway clear"}};
 assert.equal(run(allowed,p,l.lastAt+300000).touches,1);
});
test("withdrawn clearance below decision height still prevents touchdown",()=>{
 const p={...offset(threshold,270,.1),heading:90,groundSpeedKt:casToTas(plan.vappIasKt,1080),altitudeFt:1080,aglFt:80,airborne:true};
 const l={...beginLanding({...handoff,pose:p},plan,0),clearance:{granted:false,reason:"Runway occupied"}};
 const n=stepLanding(l,p,1000);assert.equal(n.landing.stage,"Go-around");assert.equal(n.touchdown,undefined);
});

test("landing clearance is withheld during actual departure line-up, takeoff and protected initial climb; handoff releases it",()=>{
 const s={records:{}},own={id:2,key:plan.key,ident:plan.ident,shapes:[]};
 for(const stage of ["Line-up","Line-up ready","Takeoff","Initial climb"]){
  const c=landingClearance(s,plan,1,pose,[{...own,stage}]);
  assert.equal(c.granted,false,stage);assert.equal(c.reason,"Runway occupied");
 }
 assert.equal(landingClearance(s,plan,1,pose,[]).granted,true);
});

test("long A380 final is not aborted by the old eight-minute timeout",()=>{
 const r={...runway,opposite:offset(threshold,90,4500/1852),lengthFt:14764};
 const p={...pose,...offset(threshold,270,24),altitudeFt:1000+318*24.22,aglFt:318*24.22,groundSpeedKt:casToTas(170,1000+318*24.22)};
 const h={...handoff,modelId:"a380-800",runway:r,pose:p},plan=landingPlan(h,h.modelId);
 assert.ok(plan);
 const l=beginLanding(h,plan,0),end=run(l,p,900000);
 assert.equal(end.touches,1);assert.ok(end.landing.touchdownAt>480000);
 assert.equal(end.landing.stage,"Awaiting runway exit");
 const mid=run(l,p,480000);assert.equal(mid.landing.stage,"Final");
 assert.deepEqual(run(mid.landing,mid.pose,900000),end);
});

import {AIRCRAFT} from "../src/aircraft.js";
import {performanceProfile,PERFORMANCE_VERSION} from "../src/flightPerformance.js";
for(const model of AIRCRAFT.filter(a=>a.marketEligible&&["narrow","wide","regional","cargo"].includes(a.role))){
 test("catalogue landing audit: "+model.id,()=>{
  const perf=performanceProfile(model.id,PERFORMANCE_VERSION);assert.ok(perf,"Missing performance");
  const r={...runway,opposite:offset(threshold,90,4500/1852),lengthFt:14764};
  for(const nm of [8,24]){
   const agl=318*(nm+.22),p={...pose,...offset(threshold,270,nm),altitudeFt:1000+agl,aglFt:agl,groundSpeedKt:casToTas(Math.min(180,perf.approachIAS+20),1000+agl)};
   const h={...handoff,modelId:model.id,performanceVersion:PERFORMANCE_VERSION,runway:r,pose:p},plan=landingPlan(h,model.id);
   assert.ok(plan,"Missing feasible landing plan");
   const l={...beginLanding(h,plan,0),clearance:{granted:true,reason:"Runway clear"}};
   const end=run(l,p,1800000);
   assert.equal(end.touches,1,JSON.stringify(end.landing));assert.equal(end.landing.stage,"Awaiting runway exit");assert.equal(end.pose.groundSpeedKt,0);
   console.log("LANDING_AUDIT "+JSON.stringify({model:model.id,nm,vapp:plan.vappIasKt,on:end.landing.touchdownAt,stop:end.landing.stoppedAt}));
  }
 });
}
