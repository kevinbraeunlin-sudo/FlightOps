import test from "node:test";import assert from "node:assert/strict";
import {LAB_SCENARIOS,labScenario,labSnapshot,runLabChecks} from "../src/groundTrafficLab.js";
test("all six isolated test scenarios produce independently specified expected detections",()=>{
 const checks=runLabChecks();assert.equal(checks.length,6);
 for(const c of checks)assert.ok(c.passed,JSON.stringify(c));
 assert.equal(checks.find(c=>c.id==="stress100").aircraft,100);
 assert.equal(checks.find(c=>c.id==="stress100").detected,50);
});
test("scenario replay is deterministic, all times stay in bounds and graph matches only mapped test paths",()=>{
 for(const s of LAB_SCENARIOS){const a=labSnapshot(s.id,30);assert.deepEqual(a,labSnapshot(s.id,30));assert.equal(labSnapshot(s.id,-1).seconds,0);assert.equal(labSnapshot(s.id,61).seconds,60);
 for(let t=0;t<=60;t++)assert.equal(labSnapshot(s.id,t).unlocated,0,s.id+" at "+t);
 assert.ok(labScenario(s.id).lines.length);}
});
test("clear scenario has no false positives through complete timeline; crossing and opposite pass through without control",()=>{
 for(let t=0;t<=60;t++)assert.equal(labSnapshot("clear",t).conflicts.length,0);
 assert.equal(labSnapshot("junction",30).conflicts[0].kind,"junction");
 assert.equal(labSnapshot("opposing",30).conflicts[0].kind,"opposing");
 assert.equal(labSnapshot("opposing",60).conflicts.length,0);
});

test("stress case prunes distant pairs without changing all-aircraft detection",()=>{const x=labSnapshot("stress100",30);assert.equal(x.totalPairs,4950);assert.equal(x.candidatePairs,50);assert.equal(x.conflicts.length,50);assert.equal(x.aircraft.length,100);});
