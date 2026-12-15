import test from "node:test";
import assert from "node:assert/strict";
import {assignTypeRotations} from "../src/typeRotationPlanning.js";
const v=(modelId,ready)=>({modelId,ready});
test("all registrations of one type share coverage across the week",()=>{
 const rows=[{departure:10,returnDeparture:12,variants:[v("a320neo",20)]},{departure:15,returnDeparture:17,variants:[v("a320neo",25)]},{departure:25,returnDeparture:27,variants:[v("a320neo",35)]}];
 const pools=[{modelId:"a320neo",matching:2,complete:true,horizon:100,windows:[{id:1,start:0,end:22},{id:2,start:12,end:100}]}];
 const plan=assignTypeRotations(rows,pools);
 assert.equal(plan.covered,3);assert.equal(plan.counts.a320neo,3);assert.deepEqual(plan.rows.map(r=>r.aircraftId),[1,2,2]);assert.equal(plan.rows[1].available.length,1);
});
test("two allowed types can cover one route without assigning the same tail twice",()=>{
 const rows=[{departure:10,returnDeparture:12,variants:[v("a320neo",20),v("a321neo",22)]},{departure:15,returnDeparture:17,variants:[v("a320neo",25),v("a321neo",27)]}];
 const pools=[{modelId:"a320neo",matching:1,complete:true,horizon:100,windows:[{id:1,start:0,end:100}]},{modelId:"a321neo",matching:1,complete:true,horizon:100,windows:[{id:2,start:0,end:100}]}];
 const plan=assignTypeRotations(rows,pools);
 assert.equal(plan.covered,2);assert.deepEqual(plan.counts,{a320neo:1,a321neo:1});assert.equal(assignTypeRotations(rows,pools,{fleetLimit:1}).covered,1);
});
test("unknown forecast and inadequate full-cycle windows are distinguished",()=>{
 const row={departure:10,returnDeparture:15,variants:[v("a320neo",30)]};
 const pool={modelId:"a320neo",matching:1,horizon:25,complete:true,windows:[{id:1,start:0,end:25}]};
 assert.equal(assignTypeRotations([row],[pool]).rows[0].status,"unknown");
 assert.equal(assignTypeRotations([row],[{...pool,horizon:100}]).rows[0].status,"uncovered");
});

test("demand-aware scoring can choose different available types per departure",()=>{const rows=[{departure:10,returnDeparture:12,variants:[v("a320neo",20),v("a321neo",22)]},{departure:30,returnDeparture:32,variants:[v("a320neo",40),v("a321neo",42)]}];const pools=[{modelId:"a320neo",matching:1,complete:true,horizon:100,windows:[{id:1,start:0,end:100}]},{modelId:"a321neo",matching:1,complete:true,horizon:100,windows:[{id:2,start:0,end:100}]}];const plan=assignTypeRotations(rows,pools,{score:(r,c)=>Number(c.id===(r.departure===10?1:2))});assert.deepEqual(plan.rows.map(r=>r.aircraftId),[1,2]);});
