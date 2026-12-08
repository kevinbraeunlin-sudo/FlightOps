import test from "node:test";import assert from "node:assert/strict";
import {buildGroundPlan,withRunwayHold,groundDeparturePosition,validateGroundDeparture} from "../src/groundMovement.js";
import {findRunwayHoldPoint,planRunwayHold,createRunwayPlanner,flightRunwayWindows} from "../src/runwayReservations.js";
import {observeTaxiOut} from "../src/taxiOutTiming.js";
const p=(lat,lng)=>({lat,lng});
const points=[p(-.006,0),p(0,0),p(0,.0007)],modelId="a320neo",version=4,departure={mode:"rollout"},speedKt=25;
const durationMs=buildGroundPlan(points,speedKt,version,modelId,departure,1).durationMs;
const g={points,modelId,version,departure,speedKt,durationMs,dynamicsVersion:1,standId:"node/1",taxiRoute:{status:"automatic",edges:["1:2"],directedEdges:["1:2"],preferredWayIds:[]}};
const rw={ident:"09",threshold:points.at(-1),opposite:p(0,.04)};
const data={features:[{kind:"runway",ref:"09/27",nodeIds:[2,3],geometry:[{lat:0,lon:0},{lat:0,lon:.04}]}],graph:{nodes:{1:{lat:-.006,lon:0},2:{lat:0,lon:0},3:{lat:0,lon:.04}},edges:[{from:1,to:2,kind:"taxiway"}]}};
const f={aircraftId:1,origin:{id:1,elevationFt:0},destination:{id:2,elevationFt:0},departure:1000000,runwayPlan:{departure:rw},motionProfile:{modelId},gates:{departure:{id:g.standId,position:points[0]}},groundDeparture:g};
test("mapped hold short stops and resumes continuously, preserves off-block and snapshot",()=>{
 const point=findRunwayHoldPoint(g,rw,data);assert.ok(point);
 const h=withRunwayHold(g,point.partIndex,point.fraction,60000),plan=buildGroundPlan(points,speedKt,version,modelId,departure,1,h.runwayHold),s=plan.forward.segments.find(s=>s.phase==="Hold short");
 assert.ok(s);assert.ok(h.durationMs>durationMs+60000);
 const held={...f,groundDeparture:h},at=f.departure+s.start*1000;
 const before=groundDeparturePosition(held,at-10),a=groundDeparturePosition(held,at+1),b=groundDeparturePosition(held,at+59000),after=groundDeparturePosition(held,at+60010);
 assert.equal(a.phase,"Hold short");assert.equal(a.groundSpeedKt,0);assert.deepEqual(a,b);assert.ok(before.groundSpeedKt<.1&&after.groundSpeedKt<.1);
 assert.deepEqual(validateGroundDeparture(JSON.parse(JSON.stringify(h)),held),h);
 assert.equal(observeTaxiOut(held,f.departure+h.durationMs).taxiOutObservation.plannedMs,durationMs);
 assert.equal(findRunwayHoldPoint(g,rw,{features:[],graph:data.graph}),null);
});
test("runway conflict shifts takeoff reservation but not off-block; no fake hold for unknown runway",()=>{
 const perf={durationMs:600000,segments:[{phase:"Takeoff",start:0,end:40}]},windows=flightRunwayWindows(f,{1:data},perf),take=windows.find(w=>w.kind==="Takeoff");
 const peer={...take,start:take.start-20000,end:take.end+30000};
 const planner={check(candidate){const w=flightRunwayWindows(candidate,{1:data},perf).find(w=>w.kind==="Takeoff");return w.start<peer.end&&w.end>peer.start?{candidate:w,committed:peer}:null;}};
 const h=planRunwayHold(f,[],perf,planner,data);assert.ok(h?.runwayHold);assert.equal(planner.check({...f,groundDeparture:h}),null);assert.ok(h.durationMs>durationMs);assert.equal(planRunwayHold(f,[],perf,planner,{features:[],graph:data.graph}),null);
});

 test("runway queue hold outside protection does not reserve the runway before release",()=>{
 const perf={durationMs:600000,segments:[{phase:"Takeoff",start:0,end:40}]};
 const point=findRunwayHoldPoint(g,rw,data);assert.ok(point);
 const h=withRunwayHold(g,point.partIndex,point.fraction,60000),plan=buildGroundPlan(points,speedKt,version,modelId,departure,1,h.runwayHold);
 const stop=plan.forward.segments.find(s=>s.phase==="Hold short");assert.ok(stop);
 const windows=flightRunwayWindows({...f,groundDeparture:h},{1:data},perf).filter(w=>w.kind==="Line-up");
 assert.ok(windows.length>0);assert.ok(windows.every(w=>w.start>=f.departure+stop.end*1000-1));
 });
