import test from "node:test";
import assert from "node:assert/strict";
import {arrivalWindow,arrivalBoundaryDistance,finalSlotDeadline,fitsArrivalSlot} from "../src/progressiveArrivalWindow.js";
import {offset} from "../src/runwayPlanning.js";
import {liveShape} from "../src/liveAircraftGround.js";
const airport={id:1,lat:48.35,lng:11.78},threshold=airport;
const south=offset(airport,180,1.3);
const northRunway={ident:"08L",threshold,heading:80},southRunway={ident:"08R",threshold:south,heading:80};
const point=(p,h,n)=>offset(p,h,n);
test("approach entry and outbound downwind do not use direct radial final time",()=>{
 const start=point(threshold,170,5),base=point(start,260,15),intercept=point(threshold,260,13);
 const pose={...point(start,80,2),heading:260,groundSpeedKt:220,altitudeFt:6000};
 const a={stage:"Downwind",runway:northRunway,points:{start,base,intercept}};
 assert.ok(arrivalBoundaryDistance(a,pose)>10);
 const r={destinationId:1,groundPreview:{pose,approach:a}},s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:r}};
 // The modeled early-turn path leaves enough time for a 120s departure
 // plus the 30s buffer, but not for an arbitrarily long 180s clearance.
 assert.ok(arrivalWindow(s,airport,{key:"08L/26R"},1,0,120000).allowed);
 assert.equal(arrivalWindow(s,airport,{key:"08L/26R"},1,0,180000).allowed,false);
});
test("fresh Center assignment on independent parallel runway does not block departure",()=>{
 const pose={...point(south,260,15),heading:80,groundSpeedKt:270,altitudeFt:6000};
 const s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:{pose,center:{stage:"Descent"},arrivalIntent:{checkedAt:0,runway:southRunway}}}}};
 const n=liveShape({...threshold,heading:80},"a320neo",airport),q=liveShape({...south,heading:80},"a320neo",airport);
 const plan={key:"08L/26R",shapes:[n]},barriers=[{key:"08R/26L",shape:q}];
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,barriers).allowed,true);
 s.records.a.groundPreview.arrivalIntent.runway=northRunway;
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,barriers).allowed,false);
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,barriers).arrivalRunway,"08L");
});

test("established same-direction Tower final allows a timed departure, but not inside the 3.5 NM new-start gate",()=>{
 const now=1000,plan={key:"08L/26R",ident:"08L",heading:80,shapes:[]};
 const runway={...northRunway,vappIasKt:145};
 const mk=nm=>{
  const pose={...offset(threshold,260,nm),heading:80,groundSpeedKt:180,altitudeFt:4000};
  return {tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:{pose,landing:{stage:"Final",plan:runway}}}}};
 };
 const distant=mk(10),deadline=finalSlotDeadline(runway,distant.records.a.groundPreview.pose,now,145);
 const w=arrivalWindow(distant,airport,plan,1,now,now+70000);
 assert.ok(w.allowed);assert.deepEqual(w.finalSlots,[2]);assert.equal(w.bufferSeconds,30);
 assert.equal(w.earliest,deadline);
 assert.equal(fitsArrivalSlot(deadline,deadline),false);
 assert.equal(fitsArrivalSlot(deadline-1,deadline),true);
 assert.ok(deadline-now>=70000);
 assert.equal(arrivalWindow(mk(4),airport,plan,1,now,now+1000,[],"lineup").allowed,false);
 assert.equal(arrivalWindow(mk(6),airport,plan,1,now,now+1000,[],"lineup").allowed,true);
 assert.equal(arrivalWindow(mk(4),airport,plan,1,now,now+1000).allowed,true);
 assert.equal(arrivalWindow(mk(3),airport,plan,1,now,now+1000).allowed,false);
 assert.deepEqual(arrivalWindow(mk(3),airport,plan,1,now,now+1000).finalSlots,[]);
 assert.equal(arrivalWindow(distant,airport,{...plan,ident:"26R"},1,now,now+70000).allowed,false);
});
test("unassigned and unstable finals never create a conditional departure slot",()=>{
 const now=0,plan={key:"08L/26R",ident:"08L",heading:80};
 const pose={...offset(threshold,260,10),heading:125,groundSpeedKt:180,altitudeFt:4000};
 const s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:{pose,landing:{stage:"Final",plan:{...northRunway,vappIasKt:145}}}}}};
 assert.deepEqual(arrivalWindow(s,airport,plan,1,now,70000).finalSlots,[]);
 delete s.records.a.groundPreview.landing;
 assert.equal(arrivalWindow(s,airport,plan,1,now,70000).allowed,false);
});

test("verified same-runway airborne holding alone does not close departure window",()=>{
 const plan={key:"08L/26R",ident:"08L",heading:80};
 const pose={...offset(threshold,260,5),heading:260,groundSpeedKt:220,altitudeFt:6000};
 const s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:{pose,approach:{stage:"Hold",runway:northRunway,holdTurnDeg:300}}}}};
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,[],"lineup").allowed,true);
 assert.equal(arrivalWindow(s,airport,plan,1,0,90000).allowed,true);
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,[],"rollout").allowed,false);
 s.records.a.groundPreview.approach.runwayUnavailable=true;
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,[],"lineup").allowed,false);
});

test("known pre-final stages do not impose a departure holding point veto",()=>{
 const plan={key:"08L/26R",ident:"08L",heading:80};
 const pose={...offset(threshold,260,5),heading:260,groundSpeedKt:220,altitudeFt:6000};
 const g={pose,approach:{stage:"Entry",runway:northRunway}};
 const s={tails:[{id:2,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:g}}};
 for(const stage of ["Entry","Downwind","Base","Hold"]){
  g.approach={stage,runway:northRunway,holdTurnDeg:170};
  const w=arrivalWindow(s,airport,plan,1,0,180000,[],"lineup");
  assert.ok(w.allowed,stage);assert.equal(w.deferredArrivals[0].stage,stage);
 }
 delete g.approach;g.center={stage:"Descent"};g.arrivalIntent={checkedAt:0,runway:northRunway};
 assert.ok(arrivalWindow(s,airport,plan,1,0,180000,[],"lineup").allowed);
 delete g.arrivalIntent;
 assert.equal(arrivalWindow(s,airport,plan,1,0,180000,[],"lineup").allowed,false);
});

test("active missed approach blocks same runway even beyond far end until rejoin, independently of final slot",()=>{
 const rw={...northRunway,opposite:offset(threshold,80,2)};
 const plan={key:"08L/26R",ident:"08L",heading:80,shapes:[]};
 const g={pose:{...offset(rw.opposite,80,3),heading:80,groundSpeedKt:220,altitudeFt:5000,airborne:true},landing:{stage:"Go-around",plan:rw}};
 const s={tails:[{id:2,phase:"Airborne",flightKey:"a",modelId:"a320neo"}],records:{a:{destinationId:1,groundPreview:g}}};
 for(const phase of ["lineup","takeoff"]){
  const w=arrivalWindow(s,airport,plan,1,1000,90000,[],phase);
  assert.equal(w.allowed,false);assert.equal(w.source,"Missed approach corridor");assert.deepEqual(w.finalSlots,[]);
 }
 delete g.landing;g.approach={stage:"Go-around",runway:rw,fieldFt:1000};
 assert.equal(arrivalWindow(s,airport,plan,1,1000,90000).source,"Missed approach corridor");
 g.approach.stage="Downwind";g.approach.runwayUnavailable=false;
 assert.equal(arrivalWindow(s,airport,plan,1,1000,90000).allowed,true);
});

import {rolloutFinalDeadline} from "../src/progressiveArrivalWindow.js";
test("rollout deadline uses 200 ft AGL but departure deadline remains conservative",()=>{
 const rw={ident:"09",heading:90,threshold:{lat:48.69,lng:9.22}},pose={...offset(rw.threshold,270,3),heading:90,groundSpeedKt:160,altitudeFt:2100,aglFt:1100};
 assert.ok(finalSlotDeadline(rw,pose,1000,145)<=1000+1);
 assert.ok(rolloutFinalDeadline(rw,pose,1000,145,1000)>1000+40000);
 assert.equal(rolloutFinalDeadline(rw,{...pose,altitudeFt:1200,aglFt:200},1000,145,1000),1000);
});

test("known Approach final uses model speed bounds while keeping 3.5NM and 5NM entry gates",()=>{
 const plan={key:"08L/26R",ident:"08L",heading:80},pose={...offset(threshold,260,8),heading:80,groundSpeedKt:165,altitudeFt:4000};
 const g={pose,approach:{stage:"Final",runway:northRunway}},s={tails:[{id:2,modelId:"a320neo",phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:g}}};
 const w=arrivalWindow(s,airport,plan,1,0,80000);assert.ok(w.allowed);assert.equal(w.decisionGateNm,3.5);
 delete s.tails[0].modelId;assert.ok(arrivalWindow(s,airport,plan,1,0,80000).earliest<w.earliest);
 s.tails[0].modelId="a320neo";g.pose={...pose,...offset(threshold,260,4)};
 assert.equal(arrivalWindow(s,airport,plan,1,0,1000,[],"lineup").allowed,false);
 g.pose={...pose,...offset(threshold,260,3)};
 assert.equal(arrivalWindow(s,airport,plan,1,0,1000).allowed,false);
});

import {predictPatternWindow,refreshPatternWindows,patternWindowCurrent,PATTERN_WINDOW_MARGIN_MS} from "../src/progressiveArrivalWindow.js";
import {beginApproach,stepApproach,approachActive} from "../src/progressiveApproach.js";
test("verified early opposite-direction pattern provides a bounded departure window, not a final slot",()=>{
 const now=1000,dest={...airport,icao:"TEST",elevationFt:1000},opposite=offset(threshold,80,2);
 const env={wall:now,runways:{1:[{le:"08L",he:"26R",lePoint:threshold,hePoint:opposite,lengthFt:12152,surface:"ASP"}]},winds:{1:{direction:80,speedKt:10,observedAt:now}}};
 const pose={...offset(threshold,0,15),heading:180,groundSpeedKt:250,altitudeFt:6000,aglFt:5000,airborne:true};
 const a=beginApproach({status:"Awaiting Approach",at:now,modelId:"a320neo",flightKey:"a",routeId:1,actualOff:0,pose,destination:dest},dest,"a320neo",now,env,null,"08L");
 assert.equal(a.stage,"Entry");
 const g={pose,approach:a},s={tails:[{id:2,phase:"Airborne",flightKey:"a",modelId:"a320neo"}],records:{a:{destinationId:1,groundPreview:g}}};
 const original=JSON.stringify(g),forecast=predictPatternWindow(a,pose,now);
 assert.ok(forecast&&forecast.deadline>now+120000);assert.equal(JSON.stringify(g),original);
 refreshPatternWindows(s,dest,now);assert.deepEqual(patternWindowCurrent(g,now),forecast);
 assert.equal(forecast.handoffAt-forecast.deadline,PATTERN_WINDOW_MARGIN_MS);
 const plan={key:"08L/26R",ident:"26R",shapes:[]};
 const w=arrivalWindow(s,dest,plan,1,now,forecast.deadline-1,[],"lineup");
 assert.ok(w.allowed);assert.equal(w.source,"Approach pattern forecast");assert.deepEqual(w.finalSlots,[]);
 assert.equal(arrivalWindow(s,dest,plan,1,now,forecast.deadline,[],"lineup").allowed,false);
 assert.equal(patternWindowCurrent(g,now+16000),null);
 g.approach={...a,stage:"Final"};assert.equal(patternWindowCurrent(g,now),null);
 g.approach={...a,runwayUnavailable:true};assert.equal(patternWindowCurrent(g,now),null);
});

test("same-direction final uses actual clearance duration, with a 3.5 NM minimum new-start gate and separate line-up gate",()=>{
 const now=1000,plan={key:"08L/26R",ident:"08L",shapes:[]};
 const runway={...northRunway,vappIasKt:145};
 const mk=(nm,gs=180)=>({tails:[{id:2,phase:"Airborne",flightKey:"a",modelId:"a320neo"}],records:{a:{destinationId:1,groundPreview:{pose:{...offset(threshold,260,nm),heading:80,groundSpeedKt:gs,altitudeFt:1000,airborne:true},landing:{stage:"Final",plan:runway}}}}});
 const allowed=(nm,seconds,phase="takeoff",gs=180)=>arrivalWindow(mk(nm,gs),airport,plan,1,now,now+seconds*1000,[],phase);
 assert.ok(allowed(6,80).allowed);
 assert.equal(allowed(6,110).allowed,false);
 assert.ok(allowed(5,55).allowed);
 assert.ok(allowed(4,40).allowed);
 assert.equal(allowed(4,60).allowed,false);
 assert.ok(allowed(3.6,35).allowed);
 assert.equal(allowed(3.5,1).allowed,false);
 assert.equal(allowed(3.4,1).allowed,false);
 assert.equal(allowed(4.5,20,"lineup").allowed,false);
 assert.ok(allowed(6,60,"lineup").allowed);
 assert.equal(allowed(6,80,"takeoff",240).allowed,false);
 assert.equal(allowed(6,80).takeoffGateNm,3.5);
 assert.deepEqual(allowed(4,40).finalSlots,[2]);
 assert.deepEqual(allowed(4,60).finalSlots,[]);
 const opposite=arrivalWindow(mk(6),airport,{...plan,ident:"26R"},1,now,now+1000);
 assert.equal(opposite.allowed,false);assert.deepEqual(opposite.finalSlots,[]);
});
