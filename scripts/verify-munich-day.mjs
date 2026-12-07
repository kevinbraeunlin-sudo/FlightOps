// Exercise a small subset against the genuine published Munich pack, not a fictional graph.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createMunichDay,createMunichEnvironment,initMunichDay,advanceMunichDay,labReport,DAY_START,MIN} from "../src/munichDayLab.js";
import {validateDispatch} from "../src/dispatcher.js";
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDM"))),runways=details.runways[home.id];
const ground=normalizeStaticPack(JSON.parse(readFileSync("public/infrastructure/EDDM.json","utf8")),home,DAY_START);
const scenario=createMunichDay(home,runways);
// One arriving A220 and one departing A320neo plus an inbound A350.
// Compress only departure times, retain the original geography, tail and all motion algorithms.
const out=scenario.profile.routes.find(r=>r.origin.id===home.id&&r.modelIds[0]==="a320neo");
const incoming=scenario.profile.routes.find(r=>r.destination.id===home.id&&r.modelIds[0]==="a220-300"&&scenario.carriers[scenario.assignments[r.id]]==="AFR");
const heavy=scenario.profile.routes.find(r=>r.destination.id===home.id&&r.modelIds[0]==="a350-900");
const routes=[out,incoming,heavy].map((r,i)=>({...r,departure:["00:02","00:04","00:06"][i]})),ids=new Set(routes.map(r=>scenario.assignments[r.id]));
scenario.profile={...scenario.profile,routes,fleet:scenario.profile.fleet.filter(a=>ids.has(a.id))};
const env=createMunichEnvironment(scenario,runways,ground);
let d=initMunichDay(scenario,env,false);d=advanceMunichDay(scenario,d,DAY_START+8*MIN,env,false);
const report=labReport(scenario,d,d.cursor,env);console.log("Munich real-pack smoke:",JSON.stringify(report));
assert.equal(d.flights.length,3);assert.ok(d.flights.every(f=>f.aircraftId==null||f.aircraftId===scenario.assignments[f.routeId]));
assert.ok(d.flights.every(f=>f.aircraftId==null||(f.origin.id===home.id?!!f.groundDeparture:!!f.groundArrival&&!f.groundArrival.blocked)));
assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(d)),scenario.profile.fleet),d);
assert.ok(report.mappedOut>=1,"Expected a mapped Munich departure");
assert.ok(report.mappedIn>=1,"Expected a mapped Munich arrival");
console.log("Real-pack smoke passed; whole-day acceptance remains manual.");
