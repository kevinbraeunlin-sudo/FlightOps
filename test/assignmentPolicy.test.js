import test from "node:test";
import assert from "node:assert/strict";
import {aircraftFitsRoute,linkedPredecessor,assignmentComparator} from "../src/assignmentPolicy.js";
test("type and range are common eligibility checks, not fixed aircraft assignment",()=>{
 const route={modelIds:["a320","a350"],predecessorId:2,returnOfId:1};
 assert.equal(aircraftFitsRoute(route,"a320",{rangeNm:3000},3000),true);
 assert.equal(aircraftFitsRoute(route,"a320",{rangeNm:3000},3001),false);
 assert.equal(aircraftFitsRoute(route,"a380",{rangeNm:9000},100),false);
 assert.equal(aircraftFitsRoute(route,"a320",null,100),false);
 assert.equal(aircraftFitsRoute(route,"a350",{},100),true);
 assert.equal(linkedPredecessor(route),2);assert.equal(linkedPredecessor({returnOfId:1}),1);assert.equal(linkedPredecessor({}),null);
});
const rows=[{id:1,ready:10,previous:7,preferredStand:false,flowStand:false},{id:2,ready:20,previous:7,preferredStand:true,flowStand:false},{id:3,ready:10,previous:8,preferredStand:false,flowStand:true},{id:4,ready:10,previous:7,preferredStand:false,flowStand:false}];
const opts={id:t=>t.id,ready:t=>t.ready,coverage:new Map([[2,3],[3,1]]),preferredId:4,linkedRoute:7,previousRoute:t=>t.previous};
test("shared comparator preserves existing physical and projected priority orders",()=>{
 const physical={...opts,readyFirst:true,preferredStand:t=>t.preferredStand,flowStand:t=>t.flowStand};
 const oldPhysical=(a,b)=>a.ready-b.ready||(opts.coverage.get(b.id)??0)-(opts.coverage.get(a.id)??0)||Number(b.id===4)-Number(a.id===4)||Number(b.preferredStand)-Number(a.preferredStand)||Number(b.flowStand)-Number(a.flowStand)||Number(b.previous===7)-Number(a.previous===7)||a.id-b.id;
 const oldProjected=(a,b)=>(opts.coverage.get(b.id)??0)-(opts.coverage.get(a.id)??0)||Number(b.id===4)-Number(a.id===4)||Number(b.previous===7)-Number(a.previous===7)||a.ready-b.ready||a.id-b.id;
 for(const a of rows)for(const b of rows){assert.equal(Math.sign(assignmentComparator(physical)(a,b)),Math.sign(oldPhysical(a,b)));assert.equal(Math.sign(assignmentComparator(opts)(a,b)),Math.sign(oldProjected(a,b)));}
 assert.deepEqual([...rows].sort(assignmentComparator(physical)).map(t=>t.id),[3,4,1,2]);
 assert.deepEqual([...rows].reverse().sort(assignmentComparator(opts)).map(t=>t.id),[2,3,4,1]);
 assert.deepEqual(rows.map(t=>t.id),[1,2,3,4]);
});
