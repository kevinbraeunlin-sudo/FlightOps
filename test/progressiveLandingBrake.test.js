import test from "node:test";
import assert from "node:assert/strict";
import {RUNWAY_CONDITIONS,landingBrakeProfile,stoppingBrakePlan,stoppingDistanceM,progressiveBrakeAt,progressiveExitBrakePlan} from "../src/progressiveLandingBrake.js";
const dry=landingBrakeProfile("a320neo","Dry"),wet=landingBrakeProfile("a320neo","Wet"),snow=landingBrakeProfile("a320neo","Snow");
test("dry/wet/snow calibrated stopping distances and heavy family limits; no ice state",()=>{
 assert.deepEqual(RUNWAY_CONDITIONS,["Dry","Wet","Snow"]);assert.equal(landingBrakeProfile("a320neo","Ice").condition,"Wet");
 const distances=[dry,wet,snow].map(p=>stoppingDistanceM(145,p));assert.ok(distances[0]<distances[1]&&distances[1]<distances[2]);assert.ok(distances[2]<2500);
 assert.ok(stoppingDistanceM(145,landingBrakeProfile("a380-800","Dry"))>distances[0]);
});
test("ramp, delay, distance integration, speed continuity and exact final stop",()=>{
 for(const profile of [dry,wet,snow]){
  const b=stoppingBrakePlan(145,profile),start=progressiveBrakeAt(b,0),end=progressiveBrakeAt(b,b.seconds);
  assert.equal(start.speedKt,145);assert.equal(start.deceleration,0);assert.ok(Math.abs(end.speedKt)<1e-6);assert.ok(Math.abs(end.distanceM-b.distanceM)<1e-6);assert.ok(end.deceleration<1e-6);
  assert.ok(Math.abs(progressiveBrakeAt(b,profile.delay/2).speedKt-145)<1e-8);
  let prev=start;
  for(let t=.1;t<=b.seconds;t+=.1){const q=progressiveBrakeAt(b,t);assert.ok(q.speedKt<=prev.speedKt+1e-7&&q.distanceM>=prev.distanceM-1e-7);assert.ok(q.deceleration<=profile.max+1e-7);assert.ok(Math.abs(q.deceleration-prev.deceleration)<=profile.jerk*.1+1e-7);prev=q;}
  assert.deepEqual(progressiveBrakeAt(JSON.parse(JSON.stringify(b)),13.2),progressiveBrakeAt(b,13.2));
 }
});
test("earlier exits require actual braking capacity; replan retains actual braking rate",()=>{
 const normal=progressiveExitBrakePlan(2500,145,30,dry),comfort=progressiveExitBrakePlan(2500,145,30,dry,"Comfort"),fast=progressiveExitBrakePlan(2500,145,30,dry,"Expedite");
 assert.ok(normal&&comfort&&fast);
 assert.ok(Math.abs(comfort.peakDecel-normal.peakDecel)<1e-6&&Math.abs(normal.peakDecel-fast.peakDecel)<1e-6);
 const short=stoppingDistanceM(145,dry)-100;assert.ok(progressiveExitBrakePlan(short,145,30,dry,"Expedite"));assert.equal(progressiveExitBrakePlan(short,145,30,snow,"Expedite"),null);
 assert.equal(progressiveExitBrakePlan(50,145,30,dry,"Expedite"),null);
 const q=progressiveBrakeAt(normal,4),next=progressiveExitBrakePlan(2000,q.speedKt,30,dry,"Expedite",q.deceleration,0);
 assert.ok(next);assert.ok(Math.abs(progressiveBrakeAt(next,0).deceleration-q.deceleration)<1e-8);assert.ok(Math.abs(progressiveBrakeAt(next,0).speedKt-q.speedKt)<1e-8);
 const end=progressiveBrakeAt(next,next.seconds);assert.ok(Math.abs(end.distanceM-2000)<1e-6);assert.ok(Math.abs(end.speedKt-30)<1e-6);
});

test("target-point braking avoids early low-speed coast and obeys exact distance, jerk and surface limits",()=>{
 for(const profile of [dry,wet,snow,landingBrakeProfile("a380-800","Dry")]){
  for(const distance of [2500,3200]){
   const b=progressiveExitBrakePlan(distance,145,33,profile,"Expedite");
   assert.ok(b);assert.equal(b.coastM,0);assert.equal(b.coastSeconds,0);
   const end=progressiveBrakeAt(b,b.seconds);
   assert.ok(Math.abs(end.distanceM-distance)<1e-5);assert.ok(Math.abs(end.speedKt-33)<1e-6);
   const before=progressiveBrakeAt(b,b.seconds-5);
   assert.ok(before.speedKt>33+.01);assert.ok(before.distanceM<distance);
   assert.ok(b.peakDecel<=profile.max+1e-7);
  }
 }
 const first=progressiveExitBrakePlan(1800,145,30,dry,"Expedite");assert.ok(first);
 const now=progressiveBrakeAt(first,5),next=progressiveExitBrakePlan(2500,now.speedKt,30,dry,"Expedite",now.deceleration,0);
 assert.ok(next);assert.ok(Math.abs(progressiveBrakeAt(next,0).deceleration-now.deceleration)<1e-7);assert.equal(next.coastM,0);
 assert.ok(Math.abs(progressiveBrakeAt(next,next.seconds).distanceM-2500)<1e-5);
});
