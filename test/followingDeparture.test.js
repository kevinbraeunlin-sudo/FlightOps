import test from "node:test";import assert from "node:assert/strict";
import {buildGroundPlan,groundDeparturePosition,withTaxiControl,validateGroundDeparture} from "../src/groundMovement.js";
import {followingDeparture} from "../src/followingDeparture.js";
import {distance} from "../src/runwayPlanning.js";
const origin={id:1,ident:"AAAA",lat:0,lng:0},rw={ident:"09",threshold:{lat:0,lng:.01}},t=Date.UTC(2026,11,7,11);
const nodes={1:{lat:0,lon:0},2:{lat:0,lon:.01}},data={graph:{nodes,edges:[{from:1,to:2,kind:"taxiway"}]}};
const make=(lng,speedKt,standId="node/1")=>{const points=[{lat:0,lng},{lat:0,lng:.008},{lat:0,lng:.01}],departure={mode:"rollout"},modelId="a320neo",version=4;return {version,departure,modelId,standId,points,speedKt,durationMs:buildGroundPlan(points,speedKt,version,modelId,departure).durationMs,taxiRoute:{status:"automatic",edges:["1:2"],preferredWayIds:[]}};};
test("regulated mapped snapshot preserves endpoints, duration and validation",()=>{
 const g=make(0,25),slower=withTaxiControl(g,70);
 const f={origin,departure:t,runwayPlan:{departure:rw},motionProfile:{modelId:g.modelId},gates:{departure:{id:g.standId,position:g.points[0]}},groundDeparture:slower};
 assert.ok(slower.durationMs>g.durationMs);assert.deepEqual(validateGroundDeparture(slower,f),slower);
 for(const at of [0,slower.durationMs])assert.ok(groundDeparturePosition(f,t+at).groundSpeedKt<.002);
 assert.ok(distance(groundDeparturePosition(f,t+slower.durationMs),g.points.at(-1))<.000001);
});
test("new departure checks committed peers; no traffic preserves base, close peer defers",()=>{
 const g=make(0,25),leader=make(.00001,20,"node/2"),f={aircraftId:2,origin,departure:t,arrival:t+3600000,runwayPlan:{departure:rw},groundDeparture:leader};
 assert.equal(followingDeparture(g,t,origin,rw,1,[],data).ground,g);
 const near=followingDeparture(g,t,origin,rw,1,[f],data);assert.equal(near.ground,null);assert.equal(near.status,"wait");
 const later=followingDeparture(g,t+leader.durationMs,origin,rw,1,[f],data);assert.equal(later.ground,g);
});
