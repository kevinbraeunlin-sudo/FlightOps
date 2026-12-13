import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath} from "../src/liveAircraftGround.js";
import {buildGroundPlan} from "../src/groundMovement.js";
import {towPlanFlightConflict,legacyTowFlightConflict,committedTowConflict,legacyTowStandConflict,towDestinationConflict} from "../src/legacyTowTraffic.js";
const airport={id:1,lat:48.35,lng:11.78},p=(bearing,m)=>offset(airport,bearing,m/1852);
const shifted=(q,b,m)=>offset(q,b,m/1852);
const path=liveGroundPath([p(270,150),p(90,150)],"a320neo",22.5,false,true),plan={paths:[path]};
const jobs={1:{aircraftId:1,airportId:1,plan}};
test("concurrent tow destinations cannot permanently block the other route, in either direction",()=>{
 const row=(north,start,end,label)=>({modelId:"a320neo",paths:[liveGroundPath([shifted(p(270,150),0,north),shifted(p(90,150),0,north)],"a320neo",22.5,false,true)],target:{position:end,heading:90,label}});
 const a=row(0,null,p(90,150),"A");
 const clear=row(500,null,shifted(p(90,150),0,500),"B");
 const active={1:{aircraftId:1,airportId:1,plan:a}};
 assert.equal(towDestinationConflict(clear,active,airport,2),null);
 assert.equal(towDestinationConflict(clear,{1:{...active[1],airportId:2}},airport,2),null);
 // Different stand IDs/labels alone cannot prove that the path is clear.
 const endsOnA={...clear,paths:[liveGroundPath([p(0,500),airport],"a320neo",22.5,false,true)],target:{position:airport,heading:180,label:"C"}};
 assert.match(towDestinationConflict(endsOnA,active,airport,2).reason,/new destination C/);
 assert.match(towDestinationConflict(a,{2:{aircraftId:2,airportId:1,plan:endsOnA}},airport,1).reason,/active tow destination C/);
 assert.match(towDestinationConflict(clear,{1:{...active[1],plan:{paths:[]}}},airport,2).reason,/unverified/);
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
test("incoming stand allocation avoids the active tow corridor",()=>{
 assert.equal(legacyTowStandConflict(jobs,airport,{position:airport,heading:90},"a320neo",2),true);
 assert.equal(legacyTowStandConflict(jobs,airport,{position:p(0,500),heading:90},"a320neo",2),false);
});
