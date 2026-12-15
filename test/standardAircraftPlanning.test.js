import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT,getAircraft} from "../src/aircraft.js";
import {suggestedStandardCabin,planningStandardCabin} from "../src/airlineCabins.js";
import {defaultCabin,cabinStats} from "../src/cabin.js";
import {candidateRouteCabins} from "../src/routeCabinOptimization.js";
import {rankStandardAircraft} from "../src/routePlanning.js";
test("valid standard cabins across all passenger manufacturers; regional defaults economy plus premium",()=>{
 for(const m of AIRCRAFT.filter(m=>m.marketEligible&&m.role!=="cargo"&&m.maxPassengers>0)){
  const c=suggestedStandardCabin(m);assert.ok(cabinStats(m,c).valid,m.id);assert.ok(c.economy.count>0,m.id);assert.ok(c.premium.count>0,m.id);assert.equal(c.first.count,0);
  if(m.role==="regional")assert.equal(c.business.count,0);else assert.ok(c.business.count>0,m.id);
 }
});
test("existing cabin standard wins over new game recommendation",()=>{
 const m=getAircraft("737-800"),old=defaultCabin(m);assert.deepEqual(planningStandardCabin({airlineCabins:[{modelId:m.id,cabin:old}],fleet:[]},m),old);
 assert.deepEqual(planningStandardCabin({fleet:[{id:1,modelId:m.id,cabin:old}]},m),old);
});
test("regional route optimization does not introduce business or first automatically",()=>{
 const m=getAircraft("crj-900"),standard=suggestedStandardCabin(m),days=[{expectedByClass:{economy:70,premium:15,business:10,first:5},scheduled:1}];
 assert.ok(candidateRouteCabins(m,standard,[{days}],500,1).every(c=>c.business.count===0&&c.first.count===0));
});
test("load-first selection is manufacturer neutral and rejects tiny or loss-making aircraft",()=>{
 const ranked=rankStandardAircraft([{modelId:"crj-900",booked:90,seats:90,net:1000},{modelId:"737-800",booked:180,seats:185,net:2000},{modelId:"a321neo",booked:195,seats:230,net:3000},{modelId:"e190",booked:105,seats:105,net:2000},{modelId:"737-max-8",booked:200,seats:200,net:-1}]);
 assert.equal(ranked[0].modelId,"737-800");assert.equal(ranked.length,2);
});
