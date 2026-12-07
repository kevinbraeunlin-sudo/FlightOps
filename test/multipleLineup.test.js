import test from "node:test";import assert from "node:assert/strict";
import {multipleLineupPlan,multipleLineupFrame,lineupLabInput,runMultipleLineupChecks} from "../src/multipleLineup.js";
import {queueLabRequests} from "../src/departureQueue.js";
test("downstream departure first, upstream lineup permitted; takeoff waits simulated distance",()=>{
 const p=multipleLineupPlan(lineupLabInput(queueLabRequests(6)));
 assert.equal(p[0].entry,"A3");assert.equal(p[1].entry,"A1");assert.equal(p[0].lineup,p[1].lineup);
 const f=multipleLineupFrame(p,10);assert.equal(f.onRunway.length,2);assert.equal(f.active.length,0);
 assert.equal(multipleLineupFrame(p,25).active.length,1);assert.equal(p[1].start,p[0].end+60);
 assert.ok(p[2].lineup>=p[0].end);
 const single=multipleLineupPlan(lineupLabInput(queueLabRequests(6)),{allowMultiple:false});
 assert.ok(single.every((r,i)=>!i||r.lineup>=single[i-1].end));
});
test("ahead or same entry cannot line up before leader clear",()=>{
 const r=(id,offsetM,entry)=>({id,offsetM,entry,runway:"08L",readyAt:0,occupancySeconds:40,model:"A320neo"});
 for(const second of [r(2,300,"A3"),r(2,0,"A1")]){
  const p=multipleLineupPlan([r(1,0,"A1"),second]);assert.ok(p[1].lineup>=p[0].end);
 }
});
test("known arrival intervals block all runway presence and replay is deterministic",()=>{
 const results=runMultipleLineupChecks(queueLabRequests);assert.ok(results.every(x=>x.passed),JSON.stringify(results));
 const arrivals=[{runway:"08L",start:10,end:150}],p=multipleLineupPlan(lineupLabInput(queueLabRequests(6)),{arrivals});
 assert.ok(p[0].lineup>=150);assert.equal(multipleLineupFrame(p,100,arrivals).onRunway.length,0);
});

import {lineupPairEligibility} from "../src/lineupGeometry.js";
import {runLineupGeometryChecks} from "../src/multipleLineup.js";
test("geometry screening rejects unknown, overlapping, insufficient-distance and same-entry staging",()=>{
 const [a,b]=lineupLabInput(queueLabRequests(6));
 assert.equal(lineupPairEligibility(a,b).allowed,true);
 assert.equal(lineupPairEligibility(a,{...b,lineupGeometry:null}).allowed,false);
 assert.equal(lineupPairEligibility({...a,lineupGeometry:{...a.lineupGeometry,remainingM:100}},b).allowed,false);
 assert.equal(lineupPairEligibility(a,{...b,offsetM:250,lineupGeometry:{...b.lineupGeometry,alignedM:250,turnAxisM:[225,250]}}).allowed,false);
 assert.equal(lineupPairEligibility(a,{...b,entry:a.entry}).allowed,false);
 assert.ok(runLineupGeometryChecks(queueLabRequests).every(c=>c.passed));
});
