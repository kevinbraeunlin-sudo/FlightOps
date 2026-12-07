import test from "node:test";import assert from "node:assert/strict";
import {buildFollowingTimeline,followingFrame,followingGap,FOLLOW_DT,FOLLOW_ACCEL,FOLLOW_BRAKE} from "../src/followingTraffic.js";
import {labControlledSnapshot,labFollowingTimeline,runFollowingChecks,runLabChecks,labSnapshot} from "../src/groundTrafficLab.js";
test("following brake, clearance, recovery and acceleration checks pass for 2, 24 and 100 aircraft",()=>{
 const checks=runFollowingChecks();assert.equal(checks.length,3);for(const c of checks)assert.ok(c.passed,JSON.stringify(c));assert.equal(checks[2].aircraft,100);
});
test("fixed timestep playback is independent of render speed and preserves detector-only scenarios",()=>{
 for(const id of ["following","stress24","stress100"]){
  const t=labFollowingTimeline(id);const target=followingFrame(t,45.37);
  for(const rate of [1,5,10]){for(let at=0;at<45.37;at+=.1*rate)followingFrame(t,at);assert.deepEqual(followingFrame(t,45.37),target);}
  for(let k=0;k<=600;k++){const a=followingFrame(t,k*.1+.05);assert.ok(a.every(s=>s.gapM==null||s.gapM>=s.requiredGapM-1e-6));}
 }
 assert.deepEqual(labControlledSnapshot("junction",30),labSnapshot("junction",30));assert.ok(runLabChecks().every(c=>c.passed));
});
test("three aircraft preserve ordering and size-dependent clearance, reject infeasible initial state",()=>{
 const p=(id,x,vx,lengthM)=>({id,x,y:0,vx,vy:0,keys:["1:2"],lengthM});
 const paths=[p(1,10,7,37.57),p(2,170,4,66.8),{...p(3,330,2,37.57),recoveryAt:45,recoverySpeed:6}];
 const t=buildFollowingTimeline(paths,60);
 for(let k=0;k<=600;k++){const a=followingFrame(t,k*.1);assert.ok(a[0].x<a[1].x&&a[1].x<a[2].x);for(const s of a)if(s.gapM!=null)assert.ok(s.gapM>=s.requiredGapM-1e-6);}
 assert.ok(followingGap(paths[0],paths[1])>followingGap(paths[0],paths[0]));
 assert.throws(()=>buildFollowingTimeline([p(1,0,7,37.57),p(2,20,2,66.8)],60),/Initial following/);
});
