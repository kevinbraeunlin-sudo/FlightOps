import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createAirportDay,createMunichEnvironment,initMunichDay,advanceMunichDay,labReport,DAY_START,MIN} from "../src/munichDayLab.js";
import {validateDispatch} from "../src/dispatcher.js";
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDS"))),runways=details.runways[home.id];
const ground=normalizeStaticPack(JSON.parse(readFileSync(process.argv[2],"utf8")),home,DAY_START);
const scenario=createAirportDay(home,runways,3,"EDDS");
const out=scenario.profile.routes.find(r=>r.origin.id===home.id&&r.modelIds[0]==="a320neo");
const incoming=scenario.profile.routes.find(r=>r.destination.id===home.id&&scenario.carriers[scenario.assignments[r.id]]==="AFR");
const routes=[out,incoming].flatMap(r=>[0,1,2].map((copy)=>({...scenario.profile.routes[r.id-1+copy*36],departure:["00:02","00:05","00:08"][copy]})));
scenario.profile={...scenario.profile,routes};
const env=createMunichEnvironment(scenario,runways,ground,process.argv.includes("--footprints"));
if(env.footprintReservations){for(const key of ["followingTraffic","dynamicTaxiRouting","junctionReservations","corridorReservations"])assert.equal(env[key],false,key);assert.equal(env.runwayOccupancy,true);assert.equal(env.runwayHolding,true);}
let d=initMunichDay(scenario,env,false);assert.equal(d.tails.length,36);d=advanceMunichDay(scenario,d,DAY_START+12*MIN,env,false);
const report=labReport(scenario,d,d.cursor,env);console.log("Stuttgart real-pack stress smoke ("+(env.footprintReservations?"footprint":"baseline")+"):",JSON.stringify(report));
assert.equal(d.flights.length,6);
assert.ok(d.flights.every(f=>f.aircraftId==null||f.aircraftId===scenario.assignments[f.routeId]));
assert.ok(d.flights.every(f=>f.aircraftId==null||(f.origin.id===home.id?!!f.groundDeparture:!!f.groundArrival&&!f.groundArrival.blocked)));
assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(d)),scenario.profile.fleet),d);
assert.ok(report.assigned>0,"Expected at least one mapped Stuttgart movement; inspect failures, do not bypass geometry");

if(env.footprintReservations)for(const f of d.flights){assert.notEqual(f.groundDeparture?.taxiRoute?.status,"traffic-alternative");assert.notEqual(f.groundArrival?.taxiRoute?.status,"traffic-alternative");assert.equal(f.groundDeparture?.trafficControl,undefined);}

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
import {liveLabReport} from "../src/progressiveLiveLab.js";
import {initPoeAirportLab,advancePoeAirportLab,poeStandAccessShapes,poeStandPairClear} from "../src/poeAirportLab.js";
import {createAirportLabEnvironment} from "../src/airportLabScenario.js";
const poeEnv=createAirportLabEnvironment(scenario,runways,ground);
const liveStart=initPoeAirportLab(scenario,poeEnv);
// Initial live POE allocation now deliberately excludes stand-access conflicts
// that the legacy dispatcher only checks as static parked footprints.
assert.deepEqual(liveStart.initialStands,initPoeAirportLab(scenario,poeEnv).initialStands,"POE initial parking must remain deterministic");
const liveParking=Object.entries(liveStart.initialStands).map(([id,stand])=>{
 const tail=scenario.profile.fleet.find(a=>a.id===Number(id));
 assert.ok(tail&&poeEnv.stands[home.id].some(s=>s.id===stand.id),"Mapped initial stand required");
 const shapes=poeStandAccessShapes(stand,tail.modelId,home);
 assert.ok(shapes,"Verified initial stand access required");
 return {id,stand,shapes};
});
assert.equal(new Set(liveParking.map(a=>a.stand.id)).size,liveParking.length);
for(let i=0;i<liveParking.length;i++)for(let j=i+1;j<liveParking.length;j++)assert.ok(poeStandPairClear(liveParking[i].shapes,liveParking[j].shapes),"Initial live stand access conflict "+liveParking[i].id+"/"+liveParking[j].id);
assert.ok(Object.keys(liveStart.initialStands).length>0);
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

