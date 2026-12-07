import test from "node:test";import assert from "node:assert/strict";
import {planDepartureQueue,departureQueueFrame,queueLabRequests,runQueueChecks} from "../src/departureQueue.js";
test("six, 24 and 100 requests preserve FIFO, eligible entries, replay and exclusive runway reservations",()=>{
 const checks=runQueueChecks();assert.equal(checks.length,3);assert.ok(checks.every(c=>c.passed),JSON.stringify(checks));
 const p=planDepartureQueue(queueLabRequests(6));assert.equal(new Set(p.map(x=>x.entry)).size,3);
 assert.equal(p[0].start,0);assert.equal(p[1].start,p[0].end+10);
 assert.equal(departureQueueFrame(p,0).active.length,1);assert.equal(departureQueueFrame(p,0).holding.length,2);
 assert.equal(departureQueueFrame(p,p[0].end).active.length,0);
 assert.equal(departureQueueFrame(p,p[1].start).active[0].id,p[1].id);
});
test("independent runway resources and stable simultaneous request priority",()=>{
 const r=(id,runway,entry,readyAt)=>({id,runway,entry,readyAt,occupancySeconds:40});
 const p=planDepartureQueue([r(2,"08L","A2",0),r(3,"08R","B1",0),r(1,"08L","A1",0),r(4,"08L","A1",200)]);
 assert.deepEqual(p.map(x=>[x.id,x.start]),[[1,0],[2,50],[3,0],[4,200]]);
 assert.equal(departureQueueFrame(p,0).active.length,2);assert.equal(departureQueueFrame(p,0).violations,0);
 assert.throws(()=>planDepartureQueue([r(1,"08L","A1",0),r(1,"08L","A2",0)]));
 assert.throws(()=>planDepartureQueue([r(1,"08L","A1",-1)]));
});
