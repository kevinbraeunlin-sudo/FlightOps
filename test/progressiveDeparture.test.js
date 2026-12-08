import test from "node:test";
import assert from "node:assert/strict";
import {beginDeparture,stepDeparture} from "../src/progressiveDeparture.js";
import {distance} from "../src/runwayPlanning.js";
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
