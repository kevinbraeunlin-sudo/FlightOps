import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath} from "../src/liveAircraftGround.js";
import {buildGroundPlan} from "../src/groundMovement.js";
import {buildSmoothGroundPlan} from "../src/smoothGroundMotion.js";
import {towPlanFlightConflict,legacyTowFlightConflict,committedTowConflict,legacyTowStandConflict,towDestinationConflict} from "../src/legacyTowTraffic.js";
const airport={id:1,lat:48.35,lng:11.78},p=(bearing,m)=>offset(airport,bearing,m/1852);
const shifted=(q,b,m)=>offset(q,b,m/1852);
const path=liveGroundPath([p(270,150),p(90,150)],"a320neo",22.5,false,true),plan={paths:[path]};
const jobs={1:{aircraftId:1,airportId:1,plan}};
test("parallel tow admission protects both final parking poses without blocking independent transfers",()=>{
 const make=(from,to,label)=>({modelId:"a320neo",paths:[liveGroundPath([from,to],"a320neo",22.5,false,true)],target:{position:to,heading:90,label}});
 const a=make(p(270,250),p(90,250),"A");
 const b=make(shifted(p(270,250),0,500),shifted(p(90,250),0,500),"B");
 const c=make(p(0,500),airport,"C");
 const active={1:{aircraftId:1,airportId:1,plan:a}};
 const before=JSON.stringify(active);
 assert.equal(towDestinationConflict(b,active,airport,2),null);
 assert.equal(towDestinationConflict(c,{},airport,2),null);
 assert.equal(towDestinationConflict(c,active,airport,1),null);
 assert.equal(towDestinationConflict(c,{1:{...active[1],airportId:2}},airport,2),null);
 assert.match(towDestinationConflict(c,active,airport,2).reason,/destination C would obstruct active tow route/);
 assert.match(towDestinationConflict(a,{2:{aircraftId:2,airportId:1,plan:c}},airport,1).reason,/active tow destination C/);
 assert.match(towDestinationConflict(b,{1:{...active[1],plan:{paths:[]}}},airport,2).reason,/unverified/);
 assert.equal(JSON.stringify(active),before);
});
function flightRoute(north){
 const start=shifted(p(270,150),0,north),end=shifted(p(90,150),0,north);
 const points=[start,end],departure={mode:"rollout"},modelId="a320neo",speedKt=22.5,version=4;
 const g={points,departure,modelId,speedKt,version,durationMs:buildGroundPlan(points,speedKt,version,modelId,departure).durationMs};
 const runway={threshold:end,opposite:shifted(end,90,2000)};
 return {g,runway};
}
test("independent mapped flight ground routes are admitted during a legacy tow",()=>{
 const {g,runway}=flightRoute(500);
 assert.equal(towPlanFlightConflict(plan,g,runway,airport),null);
 assert.equal(legacyTowFlightConflict(jobs,airport,g,runway),null);
 assert.equal(legacyTowFlightConflict(jobs,{...airport,id:2},null,null),null);
 const f={aircraftId:2,origin:airport,destination:{id:2},departure:1000,arrival:3600000,groundDeparture:g,runwayPlan:{departure:runway}};
 assert.equal(committedTowConflict(plan,[f],airport,0,1),null);
});
test("shared or unknown ground routes cannot bypass a tow reservation",()=>{
 const {g,runway}=flightRoute(0);
 assert.match(towPlanFlightConflict(plan,g,runway,airport),/overlapping/);
 assert.equal(legacyTowFlightConflict(jobs,airport,g,runway).aircraftId,1);
 assert.match(towPlanFlightConflict(plan,null,null,airport),/unverified/);
 const f={aircraftId:2,origin:airport,destination:{id:2},departure:1000,arrival:3600000,groundDeparture:g,runwayPlan:{departure:runway}};
 assert.match(committedTowConflict(plan,[f],airport,0,1),/overlapping/);
 assert.equal(committedTowConflict(plan,[f],airport,f.departure+g.durationMs+120000,1),null);
});
test("mixed arrival and tow admission protects the actual taxi-in route and destination",()=>{
 const make=(north)=>{const a=shifted(p(270,150),0,north),b=shifted(p(90,150),0,north),points=[a,p(0,north),b],modelId="a320neo",speedKt=22.5,version=2;return {modelId,points,speedKt,version,durationMs:buildSmoothGroundPlan(points,speedKt,modelId,true,null,version).durationMs,stand:{position:b,heading:90}};};
 const remote=make(500),local=make(0),rw={threshold:remote.points[0],opposite:shifted(remote.points[0],270,1500)};
 assert.equal(towPlanFlightConflict(plan,remote,rw,airport,true),null);
 assert.match(towPlanFlightConflict(plan,local,rw,airport,true),/overlapping/);
 const inbound={aircraftId:2,origin:{id:2},destination:airport,departure:0,arrival:3600000,groundArrival:local,runwayPlan:{arrival:rw}};
 assert.match(committedTowConflict(plan,[inbound],airport,1000,1),/overlapping/);
 assert.equal(committedTowConflict(plan,[{...inbound,groundArrival:remote}],airport,1000,1),null);
});
test("incoming stand allocation avoids the active tow corridor",()=>{
 assert.equal(legacyTowStandConflict(jobs,airport,{position:airport,heading:90},"a320neo",2),true);
 assert.equal(legacyTowStandConflict(jobs,airport,{position:p(0,500),heading:90},"a320neo",2),false);
});
