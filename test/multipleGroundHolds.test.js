import test from "node:test";
import assert from "node:assert/strict";
import {buildGroundPlan,withRunwayHold,groundDeparturePosition,validateGroundDeparture} from "../src/groundMovement.js";
import {holdEntries,MAX_GROUND_WAIT_MS} from "../src/groundHolds.js";
import {planRunwayHold,flightRunwayWindows} from "../src/runwayReservations.js";
import {junctionWindows,planJunctionHold} from "../src/junctionReservations.js";
import {observeTaxiOut} from "../src/taxiOutTiming.js";
const p=(lat,lng)=>({lat,lng}),points=[p(-.018,0),p(-.014,0),p(-.010,0),p(-.006,0),p(-.002,0),p(0,0),p(0,.0007)];
const version=4,modelId="a320neo",departure={mode:"rollout"},speedKt=25;
const durationMs=buildGroundPlan(points,speedKt,version,modelId,departure,1).durationMs;
const nodes=Object.fromEntries(points.slice(0,6).map((v,i)=>[i+1,{lat:v.lat,lon:v.lng}]));
Object.assign(nodes,{7:{lat:0,lon:.04},8:{lat:-.010,lon:-.004},9:{lat:-.002,lon:-.004}});
const edges=[[1,2],[2,3],[3,4],[4,5],[5,6],[3,8],[5,9]].map(([from,to])=>({from,to,kind:"taxiway"}));
const data={features:[{kind:"runway",ref:"09/27",nodeIds:[6,7],geometry:[nodes[6],nodes[7]]}],graph:{nodes,edges}};
const g={points,modelId,version,departure,speedKt,durationMs,dynamicsVersion:1,standId:"node/1",taxiRoute:{status:"automatic",edges:["1:2","2:3","3:4","4:5","5:6"],directedEdges:["1:2","2:3","3:4","4:5","5:6"],preferredWayIds:[]}};
const rw={ident:"09",threshold:points.at(-1),opposite:p(0,.04)};
const start=1000000,f={aircraftId:1,origin:{id:1,elevationFt:0},destination:{id:2,elevationFt:0},departure:start,runwayPlan:{departure:rw},motionProfile:{modelId},gates:{departure:{id:g.standId,position:points[0]}},groundDeparture:g};
const plan=h=>buildGroundPlan(h.points,h.speedKt,h.version,h.modelId,h.departure,1,h.runwayHold);
test("three independent holds keep stable original indices, stationary speeds and exact replay",()=>{
 const a=withRunwayHold(g,0,.5,20000,"junction"),b=withRunwayHold(a,2,.5,30000,"junction"),c=withRunwayHold(b,4,.5,40000);
 assert.equal(a.runwayHold.version,1);assert.equal(c.runwayHold.version,2);assert.equal(c.runwayHold.waitMs,90000);
 assert.deepEqual(holdEntries(c.runwayHold).map(h=>h.kind),["junction","junction","runway"]);
 assert.ok(c.durationMs>durationMs+90000);
 const stops=plan(c).forward.segments.filter(s=>s.phase==="Hold short"),flight={...f,groundDeparture:c};
 assert.equal(stops.length,3);assert.deepEqual(stops.map(s=>s.holdPartIndex),[0,2,4]);
 for(const s of stops){
  const at=start+s.start*1000,a=groundDeparturePosition(flight,at+1),b=groundDeparturePosition(flight,at+s.seconds*1000-1);
  assert.equal(a.groundSpeedKt,0);assert.deepEqual(a,b);assert.ok(groundDeparturePosition(flight,at-10).groundSpeedKt<.1);
  assert.ok(groundDeparturePosition(flight,at+s.seconds*1000+10).groundSpeedKt<.1);
 }
 assert.deepEqual(validateGroundDeparture(JSON.parse(JSON.stringify(c)),flight),c);
 assert.equal(observeTaxiOut(flight,start+c.durationMs).taxiOutObservation.plannedMs,durationMs);
 assert.equal(observeTaxiOut(flight,start+c.durationMs).taxiOutObservation.actualMs,c.durationMs);
 assert.equal(g.runwayHold,undefined);assert.equal(b.runwayHold.holds.length,2);
});
test("hold order, time budget, duplicate reasons and tampered save rejected",()=>{
 const a=withRunwayHold(g,2,.5,20000,"junction"),b=withRunwayHold(a,0,.5,30000,"junction"),c=withRunwayHold(b,0,.5,10000,"junction");
 assert.deepEqual(holdEntries(c.runwayHold).map(h=>h.partIndex),[0,2]);assert.equal(c.runwayHold.waitMs,60000);
 assert.throws(()=>withRunwayHold(c,0,.5,1000,"runway"));
 assert.throws(()=>withRunwayHold(c,4,.5,MAX_GROUND_WAIT_MS));
 const bad=JSON.parse(JSON.stringify(c));bad.runwayHold.waitMs++;
 assert.throws(()=>validateGroundDeparture(bad,{...f,groundDeparture:bad}));
 const reordered=JSON.parse(JSON.stringify(c));reordered.runwayHold.holds.reverse();
 assert.throws(()=>validateGroundDeparture(reordered,{...f,groundDeparture:reordered}));
});
test("two independently blocked junction windows require two holds and clear all conflicts",()=>{
 const base=junctionWindows(g,data),w1=base.find(w=>w.node==="3"),w2=base.find(w=>w.node==="5");assert.ok(w1&&w2);
 const committed=[{node:"3",start:start+w1.start,end:start+w1.end+30000}];
 const planner={check(candidate){for(const w of junctionWindows(candidate,data)){const a={...w,start:start+w.start,end:start+w.end};const b=committed.find(b=>a.node===b.node&&a.start<b.end&&a.end>b.start);if(b)return {candidate:a,committed:b};}return null;}};
 const first=planJunctionHold(g,start,1,1,[],planner,data);assert.ok(first?.runwayHold);
 const w=junctionWindows(first,data).find(w=>w.node==="5");
 committed.push({node:"5",start:start+w.start,end:start+w.end+30000});
 const second=planJunctionHold(g,start,1,1,[],planner,data);
 assert.ok(second?.runwayHold);assert.equal(holdEntries(second.runwayHold).length,2);assert.equal(planner.check(second),null);
});
test("runway hold appends after an existing junction stop and shifts takeoff",()=>{
 const a=withRunwayHold(g,0,.5,20000,"junction"),flight={...f,groundDeparture:a};
 const perf={durationMs:600000,segments:[{phase:"Takeoff",start:0,end:40}]};
 const take=c=>flightRunwayWindows(c,{1:data},perf).find(w=>w.kind==="Takeoff");
 const base=take(flight),peer={...base,start:base.start-1000,end:base.end+20000};
 const planner={check(c){const w=take(c);return w.start<peer.end&&w.end>peer.start?{candidate:w,committed:peer}:null;}};
 const held=planRunwayHold(flight,[],perf,planner,data);
 assert.ok(held?.runwayHold);assert.deepEqual(holdEntries(held.runwayHold).map(h=>h.kind),["junction","runway"]);
 assert.equal(planner.check({...flight,groundDeparture:held}),null);
 assert.ok(take({...flight,groundDeparture:held}).start>=peer.end);
});
