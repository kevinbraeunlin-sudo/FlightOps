// Developer-map smoke using published runway, taxiway and stand geometry.
// It does not claim graphical/browser or full-day acceptance.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createAirportDay,createAirportLabEnvironment,DAY_START,MIN,labWind} from "../src/airportLabScenario.js";
import {initPoeAirportLab,advancePoeAirportLab} from "../src/poeAirportLab.js";
import {queueGhostWave,processGhostQueue,GHOST_ARRIVAL_BOUNDARY_NM} from "../src/poeGhostTraffic.js";
import {liveLabMarkers,liveLabReport} from "../src/progressiveLiveLab.js";
import {distance} from "../src/runwayPlanning.js";
const [code,path]=process.argv.slice(2),catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes(code))),runways=details.runways[home.id],ground=normalizeStaticPack(JSON.parse(readFileSync(path,"utf8")),home,DAY_START);
const scenario=createAirportDay(home,runways,3,code),env=createAirportLabEnvironment(scenario,runways,ground);
env.runwayConditions={[home.id]:"Dry"};
let s=initPoeAirportLab(scenario,env);
assert.equal(s.tails.length,code==="EDDM"?102:36);
s=queueGhostWave(s,{direction:"arrival",carrier:"DLH",modelId:"a320neo",count:2,intervalSeconds:120});
s=queueGhostWave(s,{direction:"departure",carrier:"KLM",modelId:"737-800",count:1,intervalSeconds:120});
const inject=()=>processGhostQueue(s,scenario,{...env,wall:s.cursor,winds:{[home.id]:labWind(s.cursor,false,code)}});
inject();
for(const r of Object.values(s.records).filter(r=>r.ghost?.direction==="arrival")){
 const g=r.groundPreview;assert.equal(GHOST_ARRIVAL_BOUNDARY_NM,12);assert.equal(r.ghost.boundaryNm,GHOST_ARRIVAL_BOUNDARY_NM);assert.ok(Math.abs(distance(g.pose,g.approach.runway.threshold)-GHOST_ARRIVAL_BOUNDARY_NM)<1e-6);assert.deepEqual(r.actual,{});
}
const target=DAY_START+8*MIN;
while(s.cursor<target){
 const next=Math.min(target,s.ghostQueue[0]?.at??Infinity);
 assert.ok(next>s.cursor);
 s=advancePoeAirportLab(s,scenario,env,next,false);inject();
}
const report=liveLabReport(s,scenario),markers=liveLabMarkers(s,scenario),ghosts=Object.values(s.records).filter(r=>r.ghost);
for(const r of ghosts.filter(r=>r.ghost.direction==="arrival")){
 assert.equal(r.actual.OUT,undefined);assert.equal(r.actual.OFF,undefined);if(r.actual.IN!=null)assert.ok(r.actual.ON<=r.actual.IN);
}
assert.ok(markers.every(m=>[m.lat,m.lng,m.heading].every(Number.isFinite)));
assert.equal(report.runwayIntrusions,0);
const spawned=s.ghostLog.filter(e=>e.type==="spawn"),rejected=s.ghostLog.filter(e=>e.type==="spawn rejected");
assert.equal(spawned.length+s.ghostQueue.length+rejected.length,3);
console.log(code+" 3x real-map ghost smoke:",JSON.stringify({spawned,pending:s.ghostQueue,rejected,ghosts:ghosts.map(r=>({id:r.aircraftId,direction:r.ghost.direction,phase:r.groundPreview?.stage,actual:r.actual,reason:r.groundPreview?.reason??r.groundPreview?.landing?.exitReason})),retired:s.ghostArchive?.length??0,report}));
if(!spawned.length)console.warn(code+" no feasible injection with current verified geometry; see explicit pending reasons. Not an arrival/departure acceptance pass.");
