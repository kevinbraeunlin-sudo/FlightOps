import test from "node:test";
import assert from "node:assert/strict";
import {createGroundPlanCache} from "../src/groundPlanCache.js";
import {departureCountdown} from "../src/turnaroundCountdown.js";
import {aircraftLabel} from "../src/flightTelemetry.js";
test("ground cache reuses equal keys, caches null and evicts old entries",()=>{
 const c=createGroundPlanCache(2),data={},other={};let runs=0;const work=()=>++runs;
 assert.equal(c.get(data,[1,{a:2}],work),1);assert.equal(c.get(data,[1,{a:2}],work),1);
 assert.equal(c.get(data,[2],()=>null),null);assert.equal(c.get(data,[2],work),null);
 assert.equal(c.get(data,[3],work),2);assert.equal(c.get(data,[1,{a:2}],work),3);
 assert.equal(c.get(other,[1,{a:2}],work),4);assert.deepEqual(c.stats(),{hits:2,misses:5});
});
test("departure countdown uses simulation time and displays route and flight number",()=>{
 const flight={aircraftId:1,routeId:7,scheduled:3600000,number:"100",origin:{iata:"MUC"},destination:{iata:"STR"},departure:3600000};
 const start=flight.departure-1800000;
 assert.equal(departureCountdown(flight,start-1),null);
 const p=departureCountdown(flight,start,"LH",true);assert.equal(p.label,"30:00");assert.equal(p.number,"LH100");assert.equal(p.route,"MUC–STR");assert.equal(p.progress,0);assert.equal(p.routeId,7);assert.equal(p.scheduled,3600000);
 assert.equal(departureCountdown(flight,start+1000).label,"29:59");assert.equal(departureCountdown(flight,flight.departure),null);
 assert.equal(aircraftLabel({parked:true,registration:"D-AAAA",standLabel:"201A",preparation:p},16),"D-AAAA · 201A\nLH100 · MUC–STR\nPlanned 30:00");
 assert.equal(aircraftLabel({parked:true,registration:"D-AAAA",standLabel:"201A",preparation:p},11),"");
});
