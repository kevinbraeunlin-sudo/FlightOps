import test from "node:test";
import assert from "node:assert/strict";
import {recoveryScene,recoveryFrame,recoverySnapshot,runRecoveryMotionChecks} from "../src/recoveryMotion.js";
test("verified recovery is staged, reverse nose faces away from movement, no premature release",()=>{
 for(const id of ["west","east"]){
  const s=recoveryScene(id),[tug,pass,resume]=s.tracks;
  assert.equal(tug.id,id==="west"?1:2);assert.equal(tug.reverse,true);assert.ok(pass.start>tug.end&&resume.start>pass.end);
  const first=recoveryFrame(s,tug.start+1),a=first.states.find(t=>t.id===tug.id),b=first.states.find(t=>t.id!==tug.id),initial=recoveryFrame(s,0).states.find(t=>t.id===tug.id);
  assert.equal(a.status,"Tug reverse");assert.ok(a.groundSpeedKt>0&&a.groundSpeedKt<=4);assert.equal(b.groundSpeedKt,0);
  assert.ok(tug.id===1?a.x<initial.x:a.x>initial.x);assert.ok(Math.abs(a.heading-initial.heading)<.1);
  const passing=recoveryFrame(s,pass.start+1);assert.equal(passing.states.find(t=>t.id===tug.id).status,"In refuge");
  assert.equal(recoveryFrame(s,s.duration).stage,"Both cleared");
  assert.deepEqual(recoveryFrame(s,pass.start+2.123),recoveryFrame(s,pass.start+2.123));
  assert.equal(recoverySnapshot(s,tug.start+5).unlocated,0);
 }
});
test("blocked recovery does not move either aircraft",()=>{
 const s=recoveryScene("blocked");assert.equal(s.selection,null);assert.deepEqual(s.tracks,[]);
 assert.deepEqual(recoveryFrame(s,0).states,recoveryFrame(s,30).states);assert.equal(recoveryFrame(s,30).stage,"Manual recovery required");
});
test("continuous trajectories preserve sampled separation and tug speed limit",()=>{
 const rows=runRecoveryMotionChecks();assert.equal(rows.length,3);assert.ok(rows.every(r=>r.passed),JSON.stringify(rows));assert.ok(rows.every(r=>r.minGapM>=r.requiredGapM));
});
