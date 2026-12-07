import test from "node:test";
import assert from "node:assert/strict";
import {buildGroundPlan,groundDeparturePosition,validateGroundDeparture} from "../src/groundMovement.js";
import {junctionWindows,junctionConflict,createJunctionPlanner,planJunctionHold} from "../src/junctionReservations.js";
const p=(lat,lng)=>({lat,lng});
const nodes={1:{lat:-.008,lon:0},2:{lat:-.004,lon:0},3:{lat:0,lon:0},4:{lat:.004,lon:0},5:{lat:0,lon:-.004},6:{lat:0,lon:.004},7:{lat:.008,lon:0}};
const data={features:[],graph:{nodes,edges:[[1,2],[2,3],[3,4],[4,7],[5,3],[3,6]].map(([from,to])=>({from,to,kind:"taxiway"}))}};
const make=(ids,edges)=>{
 const points=ids.map(i=>p(nodes[i].lat,nodes[i].lon)),modelId="a320neo",version=4,departure={mode:"rollout"},speedKt=25;
 return {points,modelId,version,departure,speedKt,durationMs:buildGroundPlan(points,speedKt,version,modelId,departure,1).durationMs,dynamicsVersion:1,standId:"node/"+ids[0],taxiRoute:{status:"automatic",edges,preferredWayIds:[]}};
};
const a=make([1,2,3,4,7],["1:2","2:3","3:4","4:7"]),b=make([5,3,6],["3:5","3:6"]);
const f=(g,departure,aircraftId=1)=>({aircraftId,origin:{id:1,elevationFt:0},destination:{id:2},departure,arrival:departure+g.durationMs+600000,groundDeparture:g,runwayPlan:{departure:{ident:"09",threshold:g.points.at(-1)}},motionProfile:{modelId:g.modelId},gates:{departure:{id:g.standId,position:g.points[0]}}});
test("junction windows are local in time, shared nodes only, exact boundaries",()=>{
 const aw=junctionWindows(a,data),bw=junctionWindows(b,data);
 assert.equal(aw.length,1);assert.equal(bw.length,1);assert.equal(aw[0].node,"3");
 assert.ok(aw[0].start>0&&aw[0].end<a.durationMs);
 assert.equal(junctionConflict(aw,[{...bw[0],start:aw[0].end,end:aw[0].end+1000}]),null);
 assert.ok(junctionConflict(aw,[{...bw[0],start:aw[0].start,end:aw[0].end}]));
 assert.equal(junctionConflict(aw,[{...aw[0],node:"9"}]),null);
});
test("mapped junction wait holds then resumes, shifts timing and round trips",()=>{
 const planner=createJunctionPlanner({1:data}),start=1000000,aw=junctionWindows(a,data)[0],bw=junctionWindows(b,data)[0];
 const peer=f(b,start+aw.start-bw.start,2);
 assert.ok(planner.check(a,start,1,1,[peer]));
 const h=planJunctionHold(a,start,1,1,[peer],planner,data);
 assert.ok(h?.runwayHold);assert.equal(h.runwayHold.kind,"junction");assert.ok(h.durationMs>a.durationMs);
 assert.equal(planner.check(h,start,1,1,[peer]),null);
 const flight=f(h,start),plan=buildGroundPlan(h.points,h.speedKt,h.version,h.modelId,h.departure,1,h.runwayHold),stop=plan.forward.segments.find(s=>s.phase==="Hold short");
 assert.equal(groundDeparturePosition(flight,start+stop.start*1000+10).groundSpeedKt,0);
 assert.deepEqual(validateGroundDeparture(JSON.parse(JSON.stringify(h)),flight),h);
 assert.equal(planJunctionHold(a,start,1,1,[],planner,data),a);
});
test("no invented holding point on unverified graph and no self-conflict",()=>{
 const planner=createJunctionPlanner({1:data}),start=1000000,aw=junctionWindows(a,data)[0],bw=junctionWindows(b,data)[0],peer=f(b,start+aw.start-bw.start,2);
 assert.equal(planJunctionHold(a,start,1,1,[peer],planner,{features:[],graph:{nodes,edges:[]}}),null);
 assert.equal(planner.check(a,start,1,2,[peer]),null);
});
