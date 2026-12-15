import test from "node:test";
import assert from "node:assert/strict";
import {cyclicFleetRequirement,makeRoutePattern,weeklyRoutePatterns,routeFleetPool} from "../src/weeklyRoutePatterns.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
const DAY=1440,cycle={cycleMinutes:27*60,returnOffset:13*60};
const market=Array.from({length:7},()=>({expected:200}));
test("27h rotation skips Tuesday with one aircraft and respects following Monday",()=>{
 const p=weeklyRoutePatterns(cycle,market,market,{maxFleet:1});
 assert.equal(Math.max(...p.map(x=>x.weekly)),3);
 const three=p.find(x=>x.weekly===3);assert.deepEqual(three.outCounts,[1,0,1,0,1,0,0]);assert.equal(three.fleetFloor,1);
 assert.equal(cyclicFleetRequirement([0,2*DAY,4*DAY,6*DAY],27*60),2);
 assert.equal(cyclicFleetRequirement([0,DAY],DAY),1);
 assert.equal(weeklyRoutePatterns(cycle,market,market,{daily:1,maxFleet:1}).length,0);
 assert.equal(weeklyRoutePatterns(cycle,market,market,{daily:1,maxFleet:2})[0].fleetFloor,2);
});
test("return weekday is shifted across midnight and wraparound",()=>{
 const p=makeRoutePattern([6*DAY+20*60],cycle);assert.equal(p.outCounts[6],1);assert.equal(p.backCounts[0],1);assert.equal(p.fleetFloor,1);
});
test("only parked matching cabin tails with no known commitments are counted",()=>{
 const model=getAircraft("787-9"),cabin=defaultCabin(model),fleet=[1,2,3].map(id=>({id,modelId:model.id,cabin,location:{id:1},acquiredAt:0}));
 const view={active:true,plannedUntil:10000,tails:[{id:1,airportId:1,phase:"Parked"},{id:2,airportId:1,phase:"Parked"},{id:3,airportId:2,phase:"Parked"}],flights:[{aircraftId:2,scheduled:200,actual:{}}]};
 assert.deepEqual(routeFleetPool({fleet},model,cabin,1,view,100,1000),{matching:3,knownFree:1,limited:true});
});
