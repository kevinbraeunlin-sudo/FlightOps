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
