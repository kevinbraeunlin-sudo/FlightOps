import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin,cabinStats} from "../src/cabin.js";
import {candidateRouteCabins,planAircraftCabin} from "../src/routeCabinOptimization.js";
import {weeklyAircraftPreview,roundTripWeeklyPreview} from "../src/weeklyDemandPlanning.js";
import {suggestedFares} from "../src/ticketFares.js";
import {distanceNm} from "../src/schedule.js";
const a={id:1,iata:"MUC",lat:48.35,lng:11.78},b={id:2,iata:"JFK",lat:40.64,lng:-73.78},nm=distanceNm(a,b);
const model=getAircraft("787-9"),standard=defaultCabin(model),profile={blockHistory:[],groundProfiles:[]},fares=suggestedFares(nm);
const market=Array.from({length:7},(_,i)=>({at:Date.UTC(2026,11,15+i),scheduled:1,expected:250,expectedByClass:{economy:185,premium:25,business:35,first:5}}));
const markets=[{days:market,fares}];
test("candidates include standard, are deterministic, fit model capacity, and do not mutate inputs",()=>{
 const before=JSON.stringify({market,standard}),c=candidateRouteCabins(model,standard,markets,nm,1);
 assert.deepEqual(c[0],standard);assert.ok(c.length>1&&c.length<=12);
 assert.ok(c.every(x=>cabinStats(model,x).valid));assert.deepEqual(c,candidateRouteCabins(model,standard,markets,nm,1));assert.equal(JSON.stringify({market,standard}),before);
});
test("fixed-frequency optimization cannot underperform its standard and uses shared weekly booking and cost engine",()=>{
 const preview=(c,f)=>weeklyAircraftPreview(profile,a,b,market,model,c,f,1,fares);
 const p=planAircraftCabin({model,standard,markets,nm,frequency:1,preview});
 assert.ok(p.result.net>=preview(standard,1).net);assert.equal(p.frequency,1);assert.deepEqual(p.result,preview(p.cabin,1));assert.equal(Object.values(p.result.bookedByClass).reduce((a,b)=>a+b,0),p.result.booked);
 assert.ok(p.result.booked<=p.result.seats);
});
test("round-trip economics use both directions and no service can win",()=>{
 const reverse=market.map(d=>({...d,expected:0,expectedByClass:{economy:0,premium:0,business:0,first:0}}));
 const preview=(c,f)=>roundTripWeeklyPreview(profile,a,b,reverse,reverse,model,c,f,fares,fares);
 const p=planAircraftCabin({model,standard,markets:[{days:reverse,fares},{days:reverse,fares}],nm,preview});
 assert.equal(p.frequency,0);assert.equal(p.result.net,0);assert.equal(p.result.fleetFloor,0);
 const paired=(c,f)=>roundTripWeeklyPreview(profile,a,b,market,reverse,model,c,f,fares,fares);
 const fixed=planAircraftCabin({model,standard,markets:[...markets,{days:reverse,fares}],nm,frequency:1,preview:paired});
 assert.equal(fixed.result.inbound.booked,0);assert.equal(fixed.result.net,fixed.result.outbound.net+fixed.result.inbound.net);
});
