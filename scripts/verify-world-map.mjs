// Shared world sample on published geometry, not a browser or full-day acceptance test.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createWorldLabDay,createWorldLabEnvironment,DAY_START,MIN,labWind} from "../src/airportLabScenario.js";
import {initPoeAirportLab,advancePoeAirportLab} from "../src/poeAirportLab.js";
import {queueGhostWave,processGhostQueue} from "../src/poeGhostTraffic.js";
import {liveLabReport,liveLabMarkers} from "../src/progressiveLiveLab.js";
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const airports=["EDDM","EDDS"].map(code=>unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes(code))));
const packages=Object.fromEntries(airports.map((a,i)=>[a.id,{ground:normalizeStaticPack(JSON.parse(readFileSync(process.argv[i+2],"utf8")),a,DAY_START),runways:details.runways[a.id]}]));
const scenario=createWorldLabDay(airports,packages,3),env=createWorldLabEnvironment(scenario,packages);
assert.equal(scenario.profile.fleet.length,36);assert.ok(scenario.profile.routes.every(r=>airports.some(a=>a.id===r.origin.id)&&airports.some(a=>a.id===r.destination.id)));
env.runwayConditions=Object.fromEntries(airports.map(a=>[a.id,"Dry"]));
let s=initPoeAirportLab(scenario,env);
assert.equal(s.tails.length,36);
for(const a of airports)s=queueGhostWave(s,{direction:"arrival",carrier:a.icao==="EDDM"?"DLH":"EWG",modelId:"a320neo",count:1,intervalSeconds:120,airportId:a.id});
processGhostQueue(s,scenario,{...env,wall:s.cursor,winds:Object.fromEntries(airports.map(a=>[a.id,labWind(s.cursor,false,a.icao)]))});
const spawned=s.ghostLog.filter(e=>e.type==="spawn");assert.equal(spawned.length,2,JSON.stringify(s.ghostQueue));assert.equal(new Set(spawned.map(e=>e.airportId)).size,2);
const mid=advancePoeAirportLab(s,scenario,env,DAY_START+4*MIN,false),end=advancePoeAirportLab(mid,scenario,env,DAY_START+8*MIN,false),replay=advancePoeAirportLab(JSON.parse(JSON.stringify(mid)),scenario,env,DAY_START+8*MIN,false);
assert.deepEqual(end,replay);
const report=liveLabReport(end,scenario),markers=liveLabMarkers(end,scenario);
assert.equal(end.cursor,DAY_START+8*MIN);assert.equal(report.airports.length,2);assert.equal(report.runwayIntrusions,0);
assert.ok(markers.every(m=>[m.lat,m.lng,m.heading].every(Number.isFinite)));
for(const r of Object.values(end.records).filter(r=>r.ghost?.direction==="arrival")){
 assert.equal(r.actual.OUT,undefined);assert.equal(r.actual.OFF,undefined);if(r.actual.IN!=null)assert.ok(r.actual.ON<=r.actual.IN);
}
console.log("Shared world mapped smoke",JSON.stringify({airports:report.airports,ghosts:Object.values(end.records).filter(r=>r.ghost).map(r=>({airport:r.destinationId,actual:r.actual,stage:r.groundPreview?.stage})),report}));

import {activateDueAirports,activationDemands} from "../src/airportActivation.js";
// Same published packs, but initially only Munich is active. The second
// airport becomes active through actual scheduled-route demand, not camera.
const lazy=createWorldLabDay(airports,packages,1),lazyEnv=createWorldLabEnvironment(lazy,packages);
const [munich,stuttgart]=airports;lazy.dynamicActivation=true;lazy.mappedAirports=[munich];
delete lazyEnv.ground[stuttgart.id];delete lazyEnv.stands[stuttgart.id];
let world=initPoeAirportLab(lazy,lazyEnv);
const startClock=world.cursor,initialTailIds=world.tails.map(t=>t.id);
assert.equal(activationDemands(world,lazy).length,0);
let fetches=0;
const loader=async a=>{fetches++;assert.equal(a.id,stuttgart.id);return packages[a.id];};
assert.equal(await activateDueAirports(world,lazy,lazyEnv,loader),false);
assert.equal(fetches,0);
for(let i=1;i<=3;i++)world=advancePoeAirportLab(world,lazy,lazyEnv,startClock+i*60*MIN,false);
assert.ok(activationDemands(world,lazy).some(d=>d.airport.id===stuttgart.id));
const priorActual=Object.fromEntries(Object.entries(world.records).map(([k,r])=>[k,r.actual]));
const checkpoint=world.cursor;
assert.equal(await activateDueAirports(world,lazy,lazyEnv,loader),true,JSON.stringify(world.airportActivation));
assert.equal(world.cursor,checkpoint);assert.equal(fetches,1);assert.deepEqual(world.tails.map(t=>t.id),initialTailIds);
assert.deepEqual(Object.fromEntries(Object.entries(world.records).map(([k,r])=>[k,r.actual])),priorActual);
assert.equal(lazy.mappedAirports.length,2);
assert.ok(world.tails.filter(t=>t.airportId===stuttgart.id).some(t=>world.parkedStands[t.id]?.position));
assert.equal(await activateDueAirports(world,lazy,lazyEnv,loader),false);
assert.equal(fetches,1);
const next=advancePoeAirportLab(world,lazy,lazyEnv,checkpoint+MIN,false);
assert.equal(next.cursor,checkpoint+MIN);
console.log("Demand-driven real airport activation",JSON.stringify({before:munich.icao,activated:stuttgart.icao,at:checkpoint,fetches,airportActivation:next.airportActivation,airports:liveLabReport(next,lazy).airports}));
