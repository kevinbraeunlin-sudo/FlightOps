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
const scenario=createMunichDay(home,runways,1);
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

// Full 102-tail initialization and a compact 9-request wave on actual EDDM data.
// A rejected flight remains a diagnostic outcome; do not lower safety checks.
const stress=createMunichDay(home,runways),requests=[out,incoming,heavy].flatMap((r,i)=>[0,1,2].map(copy=>({...stress.profile.routes[r.id-1+copy*88],departure:["00:02","00:05","00:08"][copy]})));
stress.profile={...stress.profile,routes:requests};
const stressEnv=createMunichEnvironment(stress,runways,ground);
let sd=initMunichDay(stress,stressEnv,false);assert.equal(sd.tails.length,102);
sd=advanceMunichDay(stress,sd,DAY_START+12*MIN,stressEnv,false);
const sr=labReport(stress,sd,sd.cursor,stressEnv);
console.log("Munich 3x real-pack stress smoke:",JSON.stringify(sr));
assert.equal(sd.flights.length,9);assert.ok(sd.flights.every(f=>f.aircraftId==null||f.aircraftId===stress.assignments[f.routeId]));
assert.ok(sd.flights.every(f=>f.aircraftId==null||(f.origin.id===home.id?!!f.groundDeparture:!!f.groundArrival&&!f.groundArrival.blocked)));
assert.ok(sr.assigned>0,"Expected some mapped movements at 3x density");
assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(sd)),stress.profile.fleet),sd);

// POE-03: exercise real mapped release routing on the smoke's verified outbound stand.
import {prepareProgressiveGround,finishProgressivePushback} from "../src/progressiveGround.js";
import {labWind} from "../src/munichDayLab.js";
const poeCtx={data:ground,profile:scenario.profile,environmentAt:at=>({...env,wall:at,winds:{[home.id]:labWind(at,false,home.icao)}})};
const poeOut=d.flights.filter(x=>x.origin.id===home.id&&x.groundDeparture?.version===4);
let poeReady=0;
for(const fl of poeOut){const route=scenario.profile.routes.find(r=>r.id===fl.routeId),stand=fl.gates?.departure;if(!route||!stand)continue;const g=prepareProgressiveGround(poeCtx,route,fl.groundDeparture.modelId,stand,fl.departure);const result=g.stage==="Pushback"?finishProgressivePushback(poeCtx,route,fl.groundDeparture.modelId,g,g.endsAt):g;if(result.stage==="Taxi route ready"){poeReady++;assert.ok(result.taxi.points.length>=2);assert.ok(result.pose.groundSpeedKt<.02);}}
console.log("POE mapped outbound route-ready:",poeReady,"/",poeOut.length);
assert.ok(poeReady>0,"Expected a verified POE mapped departure on real pack");

// POE-04 first outbound slice using the actual published pack and initial stands.
import {initLiveProgressiveDay,liveLabReport} from "../src/progressiveLiveLab.js";
import {initPoeAirportLab,advancePoeAirportLab} from "../src/poeAirportLab.js";
import {createAirportLabEnvironment} from "../src/airportLabScenario.js";
const poeEnv=createAirportLabEnvironment(scenario,runways,ground);
const liveStart=initPoeAirportLab(scenario,poeEnv);
assert.deepEqual(liveStart.initialStands,initLiveProgressiveDay(scenario,initMunichDay(scenario,env,false),DAY_START,DAY_START+86400000).initialStands,"Standalone initial parking must match baseline");
const liveHour=advancePoeAirportLab(liveStart,scenario,poeEnv,DAY_START+90*MIN,false);
assert.equal(liveHour.cursor,DAY_START+60*MIN);
const liveEnd=advancePoeAirportLab(liveHour,scenario,poeEnv,DAY_START+90*MIN,false),liveReport=liveLabReport(liveEnd,scenario);
console.log("POE live outbound smoke:",JSON.stringify(liveReport));
assert.ok(Object.values(liveEnd.records).some(r=>r.groundPreview),"Expected mapped live outbound request");
assert.ok(Object.values(liveEnd.records).every(r=>r.actual.ON==null&&r.actual.IN==null),"No fabricated arrival events");
for(const r of Object.values(liveEnd.records).filter(r=>r.actual.OFF!=null)){
 const z=r.groundPreview.tower;assert.ok(z&&z.offAt===r.actual.OFF&&z.rollAt<z.offAt&&r.actual.OUT<=z.grantedAt);
 assert.ok(z.stage==="Initial climb"||z.stage==="Handoff");
}
console.log("POE actual OFF:",Object.values(liveEnd.records).filter(r=>r.actual.OFF!=null).length);
assert.ok(liveEnd.tails.every(t=>t.phase!=="Holding point"||liveEnd.records[t.flightKey].groundPreview.pose.groundSpeedKt<.002));
assert.ok(Object.values(liveEnd.records).some(r=>r.actual.OUT!=null),"Expected actual mapped movement on single home-tail Munich smoke");
const liveMid=advancePoeAirportLab(liveStart,scenario,poeEnv,DAY_START+40*MIN,false);assert.deepEqual(advancePoeAirportLab(JSON.parse(JSON.stringify(liveMid)),scenario,poeEnv,DAY_START+90*MIN,false),liveEnd);

// Parallel departure runway selection against real EDDM stand/route geometry.
// Stands seen in the practical shared-world report, on both terminal sides.
const parallelSelection=[];
const parallelLoad={runways:{},entries:{}};
for(const label of ["201A","204B","207A","221","231","234","224B"]){
 const stand=poeEnv.stands[home.id].find(s=>s.label===label&&s.position&&s.parkingVersion===2);
 if(!stand)continue;
 const g=prepareProgressiveGround(poeCtx,out,"a320neo",stand,DAY_START,parallelLoad);
 const release=g.stage==="Pushback"?finishProgressivePushback(poeCtx,out,"a320neo",g,g.endsAt,parallelLoad):g;
 if(release.stage==="Taxi route ready"){
  const runway=release.taxi.runwayEnd,node=release.taxi.runwayNodeId;
  parallelSelection.push({stand:label,runway,node,taxiM:Math.round(release.taxi.distanceM),candidates:release.departureSelection?.candidates,initialCandidates:g.departureSelection?.candidates});
  parallelLoad.runways[runway]=(parallelLoad.runways[runway]??0)+1;
  parallelLoad.entries[runway+":"+node]=(parallelLoad.entries[runway+":"+node]??0)+1;
 }
}
console.log("POE real EDDM parallel departure selection:",JSON.stringify(parallelSelection));
assert.ok(parallelSelection.length>=2,"Expected at least two verified routes on practical report stands");
assert.ok(parallelSelection.every(x=>["08L","08R"].includes(x.runway)),"No wrong-flow departure allowed");
assert.ok(parallelSelection.some(x=>x.runway==="08L")&&parallelSelection.some(x=>x.runway==="08R"),"Real EDDM departure selection must exercise both parallel runways");
