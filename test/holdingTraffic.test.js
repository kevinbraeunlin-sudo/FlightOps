import test from "node:test";import assert from "node:assert/strict";
import {labHoldingScenario,labHoldingSnapshot,runHoldingChecks,runLabChecks,runFollowingChecks} from "../src/groundTrafficLab.js";
import {holdingFrame,stopApproach} from "../src/holdingTraffic.js";
test("crossing stops, clears and resumes with type-specific continuous motion",()=>{
 const scene=labHoldingScenario("junction"),f=scene.tracks.find(t=>!t.lead);
 assert.ok(scene.releaseAt>f.approach.duration);
 const held=holdingFrame(scene,(f.approach.duration+scene.releaseAt)/2),s=held.states.find(s=>s.id===f.p.id);
 assert.equal(s.status,"Holding");assert.equal(s.speedMps,0);
 const resume=holdingFrame(scene,scene.releaseAt+1).states.find(s=>s.id===f.p.id);
 assert.ok(resume.speedMps>0&&resume.speedMps<=f.kinetics.acceleration+1e-8);
 assert.ok(holdingFrame(scene,scene.duration).states.every(s=>s.status==="Cleared"));
});
test("opposing single lane stops both without pretending a valid passing route exists",()=>{
 const scene=labHoldingScenario("opposing"),end=holdingFrame(scene,60);
 assert.equal(scene.releaseAt,null);assert.equal(end.blocked,true);assert.equal(end.holding,2);assert.equal(end.gapM,100);assert.ok(end.states.every(s=>s.speedMps===0));
 assert.throws(()=>stopApproach(1,6,.45,.65),/Infeasible/);
});
test("all controlled time samples preserve gap and mapped paths, prior checks remain intact",()=>{
 assert.ok(runHoldingChecks().every(c=>c.passed));assert.ok(runLabChecks().every(c=>c.passed));assert.ok(runFollowingChecks().every(c=>c.passed));
 for(const id of ["junction","opposing"]){const scene=labHoldingScenario(id);
 for(let i=0;i<=scene.duration*10;i++){const f=holdingFrame(scene,i/10+.05);assert.equal(f.violations,0);assert.ok(f.states.every(s=>s.speedMps>=0));}
 for(let i=0;i<=scene.duration;i++){const s=labHoldingSnapshot(id,i);assert.equal(s.unlocated,0);assert.deepEqual(s,labHoldingSnapshot(id,i));}
 }
});
