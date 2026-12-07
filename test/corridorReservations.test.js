import test from "node:test";
import assert from "node:assert/strict";
import {corridorIndex,corridorWindows,corridorConflicts} from "../src/corridorReservations.js";
import {taxiDirectionConflicts} from "../src/dynamicTaxiRouting.js";
import {buildGroundPlan,withRunwayHold} from "../src/groundMovement.js";
import {recoveryLabChecks,planDeadlockRecovery} from "../src/deadlockRecovery.js";
const p=(lat,lng)=>({lat,lng});
const nodes={1:{lat:0,lon:0},2:{lat:0,lon:.003},3:{lat:0,lon:.006},4:{lat:0,lon:.009},5:{lat:0,lon:.012},6:{lat:.003,lon:.003},7:{lat:.003,lon:.009},8:{lat:0,lon:.015},9:{lat:0,lon:-.003}};
const data={features:[],graph:{nodes,edges:[[9,1],[1,2],[2,3],[3,4],[4,5],[5,8],[2,6],[4,7]].map(([from,to])=>({from,to,kind:"taxiway"}))}};
const make=ids=>{
 const points=ids.map(i=>p(nodes[i].lat,nodes[i].lon)),modelId="a320neo",version=4,departure={mode:"rollout"},speedKt=25;
 const directedEdges=ids.slice(1).map((id,i)=>ids[i]+":"+id);
 return {points,modelId,version,departure,speedKt,durationMs:buildGroundPlan(points,speedKt,version,modelId,departure,1).durationMs,dynamicsVersion:1,taxiRoute:{directedEdges,edges:directedEdges.map(e=>e.split(":").sort((a,b)=>Number(a)-Number(b)).join(":"))}};
};
const a=make([9,1,2,3,4,5,8]),b=make([8,5,4,3,2,1,9]);
const peer=(g,start)=>({ground:g,data,arrival:false,start,end:start+g.durationMs,edges:g.taxiRoute.edges,directedEdges:g.taxiRoute.directedEdges});
test("degree-two mapped corridor is one resource with consistent opposite directions",()=>{
 const i=corridorIndex(data);assert.equal(i.byEdge.get("2:3").group,i.byEdge.get("3:4").group);assert.notEqual(i.byEdge.get("1:2").group,i.byEdge.get("2:3").group);
 const aw=corridorWindows(a,data).find(w=>w.edges.includes("2:3")),bw=corridorWindows(b,data).find(w=>w.edges.includes("3:2"));
 assert.equal(aw.id,bw.id);assert.equal(aw.direction,-bw.direction);assert.ok(aw.refined&&bw.refined);assert.ok(aw.start>0&&aw.end<a.durationMs);
});
test("opposing reservations protect entire chain; release after clearance; legacy fallback",()=>{
 const aw=corridorWindows(a,data).find(w=>w.edges.includes("2:3")),bw=corridorWindows(b,data).find(w=>w.edges.includes("3:2"));
 const start=1000000,t=start+aw.start-bw.start;
 assert.ok(corridorConflicts(a,peer(b,t),start).includes("2:3"));
 const clear=start+aw.end-bw.start+1;
 assert.ok(!corridorConflicts(a,peer(b,clear),start).includes("2:3"));
 assert.deepEqual(taxiDirectionConflicts(a,[{start,end:start+b.durationMs,edges:b.taxiRoute.edges,directedEdges:b.taxiRoute.directedEdges}],start).sort(),a.taxiRoute.directedEdges.slice().sort());
 assert.deepEqual(corridorConflicts(a,peer(a,start),start),[]);
});
test("partial traversal keeps whole-time corridor lock; holding updates reservation times",()=>{
 const partial=make([1,2,3]),row=corridorWindows(partial,data).find(w=>w.edges.includes("2:3"));
 assert.equal(row.refined,false);assert.equal(row.start,0);assert.equal(row.end,partial.durationMs);
 const held=withRunwayHold(a,0,.5,60000,"junction");
 const before=corridorWindows(a,data).find(w=>w.edges.includes("3:4")),after=corridorWindows(held,data).find(w=>w.edges.includes("3:4"));
 assert.ok(after.start>before.start+59000&&after.end>before.end+59000);
});
test("verified recovery selects shortest free retreat and refuses unavailable routes",()=>{
 const checks=recoveryLabChecks();assert.ok(checks.every(c=>c.passed));assert.equal(checks[0].plan.distanceM,150);assert.equal(checks[1].plan.distanceM,180);assert.equal(checks[2].plan,null);assert.equal(planDeadlockRecovery(null,[],[],[]),null);
});
