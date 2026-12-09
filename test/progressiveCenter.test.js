import test from "node:test";
import assert from "node:assert/strict";
import {beginCenter,stepCenter,makeApproachHandoff,centerCruiseAltitude} from "../src/progressiveCenter.js";
import {offset,distance} from "../src/runwayPlanning.js";
const origin={lat:48.69,lng:9.22},pose={...origin,heading:90,groundSpeedKt:280,altitudeFt:10000,aglFt:8800,airborne:true};
const dest=(nm)=>({...offset(origin,90,nm),elevationFt:1000});
const handoff=(destination,extra={})=>({status:"Awaiting Center",at:0,modelId:"a320neo",flightKey:"1:0",routeId:1,actualOff:-1000,pose,destination,...extra});
function run(c,p,until){const stages=new Set([c.stage]);for(let at=c.lastAt+1000;at<=until&&c.stage!=="Complete";at+=1000){const prev=p;({center:c,pose:p}=stepCenter(c,p,at));assert.ok(Math.abs(p.groundSpeedKt-prev.groundSpeedKt)<=1.5+1e-8);assert.ok(Math.abs(distance(prev,p)*3600-(prev.groundSpeedKt+p.groundSpeedKt)/2)<1e-5);stages.add(c.stage);}return {center:c,pose:p,stages:[...stages]};}
test("Center retains exact handoff, moves continuously through climb, cruise and descent and stops at Approach boundary",()=>{
 const d=dest(400),c=beginCenter(handoff(d),d,"a320neo",0);
 assert.deepEqual(c.initialPose,pose);assert.deepEqual(stepCenter(c,pose,0),{center:c,pose});
 const end=run(c,pose,6000000);
 assert.deepEqual(end.stages,["Climb","Cruise","Descent","Complete"]);
 assert.ok(distance(end.pose,d)<=15&&distance(end.pose,d)>14.7);
 assert.ok(end.pose.altitudeFt>=6000);assert.ok(end.pose.airborne);
 const h=makeApproachHandoff(end.center,end.pose,end.center.completedAt);
 assert.deepEqual(h.pose,end.pose);assert.equal(h.actualOff,-1000);assert.equal(h.status,"Awaiting Approach");
 assert.deepEqual(stepCenter(end.center,end.pose,end.center.completedAt+1000),{center:end.center,pose:end.pose});
});
test("short routes avoid unnecessary climb, and high immediate entries are flagged rather than teleported",()=>{
 const d=dest(40),c=beginCenter(handoff(d),d,"a320neo",0),n=stepCenter(c,pose,1000);
 assert.equal(n.center.stage,"Descent");assert.ok(n.pose.altitudeFt<10000);
 const near=dest(5),finish=beginCenter(handoff(near),near,"a320neo",0);
 assert.equal(finish.stage,"Complete");assert.equal(finish.entryHigh,true);assert.deepEqual(makeApproachHandoff(finish,pose,0).pose,pose);
 assert.ok(centerCruiseAltitude(5000,10000,6000,33000)<=33000);
});
test("waypoint progress and actual flight identity survive replay and handoff",()=>{
 const d=dest(200),progress={nextIndex:0,passed:[],legs:[{id:"A",fixIdent:"A",phase:"enroute",point:offset(origin,90,8)},{id:"B",fixIdent:"B",phase:"enroute",point:offset(origin,90,35)}]};
 const c=beginCenter(handoff(d,{waypointProgress:progress}),d,"a320neo",0),mid=run(c,pose,180000);
 assert.ok(mid.center.waypointProgress.nextIndex>=1);assert.equal(progress.nextIndex,0);
 const restored=JSON.parse(JSON.stringify(mid)),end=run(c,pose,3000000),again=run(restored.center,restored.pose,3000000);
 assert.deepEqual(again.center,end.center);assert.deepEqual(again.pose,end.pose);
 assert.equal(end.center.waypointProgress.nextIndex,2);assert.equal(end.center.stage,"Complete");
 assert.throws(()=>stepCenter(c,pose,2000));
});
