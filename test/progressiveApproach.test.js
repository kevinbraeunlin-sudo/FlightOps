import test from "node:test";
import assert from "node:assert/strict";
import {beginApproach,stepApproach,approachActive,makeLandingHandoff,finalCoordinates,approachTurnLead} from "../src/progressiveApproach.js";
import {offset,distance} from "../src/runwayPlanning.js";
const threshold={lat:48.69,lng:9.22},opposite=offset(threshold,90,1.6),dest={id:2,icao:"TEST",...threshold,elevationFt:1000};
const env={wall:0,runways:{2:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:9720,surface:"ASP"}]},winds:{2:{direction:90,speedKt:10,observedAt:0}}};
const pose=(point,heading=90,alt=6000)=>({...point,heading,groundSpeedKt:250,altitudeFt:alt,aglFt:alt-1000,airborne:true});
const handoff=p=>({status:"Awaiting Approach",at:0,modelId:"a320neo",flightKey:"1:0",routeId:1,actualOff:-1000,pose:p,destination:dest});
const run=(a,p,until)=>{const stages=new Set([a.stage]);for(let at=a.lastAt+1000;at<=until&&approachActive(a);at+=1000){const prev=p;({approach:a,pose:p}=stepApproach(a,p,at));assert.ok(Math.abs(p.groundSpeedKt-prev.groundSpeedKt)<=1.5+1e-8);assert.ok(Math.abs(distance(prev,p)*3600-(prev.groundSpeedKt+p.groundSpeedKt)/2)<1e-5);assert.ok(p.altitudeFt<=prev.altitudeFt);stages.add(a.stage);}return {approach:a,pose:p,stages:[...stages]};};
test("straight final intercept preserves pose, reduces speed and hands off only when stabilized",()=>{
 const p=pose(offset(threshold,270,15)),a=beginApproach(handoff(p),dest,"a320neo",0,env);
 assert.equal(a.stage,"Final");assert.equal(a.runway.ident,"09");assert.deepEqual(a.initialPose,p);assert.deepEqual(stepApproach(a,p,0),{approach:a,pose:p});
 const end=run(a,p,600000);
 assert.equal(end.approach.stage,"Complete");assert.ok(end.approach.stabilized);assert.ok(end.approach.alongNm>=6&&end.approach.alongNm<=8);
 const h=makeLandingHandoff(end.approach,end.pose,end.approach.completedAt);
 assert.deepEqual(h.pose,end.pose);assert.equal(h.status,"Awaiting Tower landing");assert.equal(h.actualOff,-1000);assert.ok(h.pose.airborne);
 assert.equal(h.ON,undefined);
});
test("off-axis entry follows continuous pattern; replay identical and no invented landing",()=>{
 const p=pose(offset(threshold,0,15),180),a=beginApproach(handoff(p),dest,"a320neo",0,env);
 assert.equal(a.stage,"Entry");assert.ok(a.points);
 const mid=run(a,p,120000),restored=JSON.parse(JSON.stringify(mid)),end=run(a,p,2400000),again=run(restored.approach,restored.pose,2400000);
 assert.deepEqual(again.approach,end.approach);assert.deepEqual(again.pose,end.pose);
 assert.ok(end.stages.includes("Downwind")&&end.stages.includes("Base")&&end.stages.includes("Final"),JSON.stringify(end.stages));
 assert.equal(end.approach.stage,"Complete",JSON.stringify(end.approach));
});
test("missing runway or field elevation explicitly unavailable; no handoff",()=>{
 const p=pose(offset(threshold,270,15)),h=handoff(p);
 for(const a of [beginApproach(h,dest,"a320neo",0,{runways:{}}),beginApproach(h,{...dest,elevationFt:null},"a320neo",0,env)]){
  assert.equal(a.stage,"Unavailable");assert.equal(approachActive(a),false);assert.throws(()=>makeLandingHandoff(a,p,0));
 }
});
test("unstabilized final cannot create Tower handoff",()=>{
 const p=pose(offset(threshold,270,6.001),90,9000),a={...beginApproach(handoff(p),dest,"a320neo",0,env),stage:"Final",points:null};
 const n=stepApproach(a,p,1000);assert.equal(n.approach.stage,"Unresolved");assert.throws(()=>makeLandingHandoff(n.approach,n.pose,1000));
 assert.ok(finalCoordinates(a.runway,n.pose).alongNm<6);
});

test("fly-by lead grows with course change, unlike a fixed fix-capture circle",()=>{
 const fix=threshold,p=pose(offset(fix,270,5),90),turn={bankDeg:25};
 assert.ok(approachTurnLead(p,fix,180,turn)>approachTurnLead(p,fix,110,turn));
 assert.ok(approachTurnLead(p,fix,270,turn)<=5);
});
