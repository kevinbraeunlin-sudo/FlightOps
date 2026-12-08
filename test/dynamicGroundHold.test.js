import test from "node:test";
import assert from "node:assert/strict";
import {continueDeparture,dynamicDeparturePosition,dynamicHoldFixture} from "../src/dynamicGroundHold.js";
import {standDeparturePosition,buildStandDeparturePlan} from "../src/standDeparture.js";
import {distance,offset} from "../src/runwayPlanning.js";
import {taxiDynamics} from "../src/taxiDynamics.js";
const command={version:1,atMs:35000,waitMs:30000};
for(const model of ["a320neo","a350-900","a380-800"])test(model+" in-motion hold preserves history, kinematics and endpoint",()=>{
 const {base}=dynamicHoldFixture(model),r=continueDeparture(base,command,model,1),p=t=>dynamicDeparturePosition(base,r,t),d=taxiDynamics(model,1);
 for(let t=0;t<=command.atMs;t+=137)assert.deepEqual(p(t),standDeparturePosition(base,t));
 assert.deepEqual(p(command.atMs),standDeparturePosition(base,command.atMs));
 assert.ok(p(command.atMs).groundSpeedKt>0);
 const stopped=p((r.stoppedAtMs+r.resumeAtMs)/2);
 assert.equal(stopped.phase,"Hold short");assert.equal(stopped.groundSpeedKt,0);
 assert.ok(distance(stopped,p(r.resumeAtMs-1))<1e-9);
 assert.ok(Math.abs(r.resumeAtMs-r.stoppedAtMs-command.waitMs)<1e-6);
 let prev=p(command.atMs);
 for(let t=command.atMs+100;t<r.plan.durationMs;t+=100){
  const next=p(t),dv=(next.groundSpeedKt-prev.groundSpeedKt)*.514444;
  assert.ok(dv<=d.acceleration*.1+.002&&dv>=-d.deceleration*.1-.002,"speed discontinuity");
  assert.ok(distance(prev,next)*1852<1.6,"position jump");prev=next;
 }
 assert.ok(r.delayMs>=command.waitMs);
 const end=p(r.plan.durationMs),oldEnd=standDeparturePosition(base,base.durationMs);
 assert.ok(distance(end,oldEnd)*1852<.02);assert.ok(Math.abs(end.groundSpeedKt-oldEnd.groundSpeedKt)<.01);
 const replay=continueDeparture(dynamicHoldFixture(model).base,JSON.parse(JSON.stringify(r.command)),model,1);
 assert.equal(replay.plan.durationMs,r.plan.durationMs);
 for(const t of [0,command.atMs+1,r.stoppedAtMs+10,r.resumeAtMs+100,r.plan.durationMs])
  assert.deepEqual(dynamicDeparturePosition(base,replay,t),p(t));
});
test("unsafe or malformed requests leave the original plan intact",()=>{
 const {base}=dynamicHoldFixture(),before=JSON.stringify(base);
 for(const c of [{...command,atMs:0},{...command,waitMs:0},{...command,atMs:base.durationMs-1},{...command,atMs:base.durationMs+10},{...command,version:2}])
  assert.throws(()=>continueDeparture(base,c,"a320neo",1));
 assert.equal(JSON.stringify(base),before);
 // Active straight segment near its end has insufficient remaining braking distance.
 const s=base.forward.segments.find(x=>x.phase==="Taxi-out"&&!x.p.control&&x.v0===x.v1&&x.v0>0);
 assert.ok(s);
 const atMs=Math.floor(s.end*1000-1);
 assert.throws(()=>continueDeparture(base,{...command,atMs},"a320neo",1),/Insufficient/);
});
test("completed mapped pushback stays unchanged and cannot receive a forward hold",()=>{
 const {points}=dynamicHoldFixture(),reverse=[offset(points[0],90,.03),points[0]];
 const base=buildStandDeparturePlan(points,22.5,"a320neo",{mode:"pushback",side:"straight",reverse},1);
 assert.throws(()=>continueDeparture(base,{...command,atMs:1000},"a320neo",1));
 const r=continueDeparture(base,{...command,atMs:base.reverse.durationMs+35000},"a320neo",1);
 for(const t of [0,base.reverse.durationMs-1,base.reverse.durationMs,r.command.atMs])assert.deepEqual(dynamicDeparturePosition(base,r,t),standDeparturePosition(base,t));
});
