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


// Reproduce reported south-apron stand 263 and all adjacent D3 stands.
// The test uses the real pack and both east/west operating directions,
// without the owner's private local wind, gate or taxi preference settings.
import {standCatalog,validateStand} from "../src/gatePlanning.js";
import {rankedRunways,distance} from "../src/runwayPlanning.js";
import {planGroundDeparture} from "../src/groundMovement.js";
import {planGroundArrival} from "../src/groundArrival.js";
import {munichD3Access} from "../src/standLeadIn.js";
const southRows=[{"id":"way/499954315","label":"261","tip":4911285980,"junction":4911285982,"spur":"way/499954318"},{"id":"way/499954316","label":"262","tip":4911285981,"junction":4911285983,"spur":"way/499954319"},{"id":"way/499954317","label":"263","tip":4911285985,"junction":4911285984,"spur":"way/499954320"},{"id":"way/498297012","label":"341","tip":4897483392,"junction":4985391297,"spur":"way/367805466"},{"id":"way/498297013","label":"342","tip":4897483391,"junction":4985391298,"spur":"way/367805467"},{"id":"way/498297014","label":"343","tip":4897483390,"junction":4985391299,"spur":"way/367805468"},{"id":"way/498297015","label":"344","tip":4897483389,"junction":4985391300,"spur":"way/367805469"},{"id":"way/498297016","label":"345","tip":4897483388,"junction":4985391301,"spur":"way/367805470"},{"id":"way/498297017","label":"346","tip":4897483387,"junction":4898021405,"spur":"way/367805472"},{"id":"way/498297018","label":"347","tip":4897483386,"junction":4898021406,"spur":"way/367805473"},{"id":"way/498355467","label":"348","tip":4897483393,"junction":4897483399,"spur":"way/498297019"},{"id":"way/498297021","label":"349","tip":4897483397,"junction":4897483395,"spur":"way/498355463"}];
const southStands=standCatalog(ground,"EDDM"),southProfile={airportPreferences:[]};
for(const r of southRows){
 const stand=southStands.find(s=>s.id===r.id);
 assert.ok(stand?.position&&stand.nodeId===r.junction,"Missing D3 lead-in "+r.label);
 assert.deepEqual(validateStand(stand).position,stand.position);
 const old={...stand,nodeId:r.tip,accessPath:stand.accessPath.slice(0,-1)};
 assert.deepEqual(munichD3Access(ground,old),stand);
 const departures=rankedRunways(runways,null,90,{airport:home,operation:"departure",modelId:"a320neo"});
 const arrivals=rankedRunways(runways,null,90,{airport:home,operation:"arrival",modelId:"a320neo"});
 const out=departures.map(end=>({end:end.ident,plan:planGroundDeparture(ground,southProfile,home.id,"a320neo",old,end,null,null,null,null,1,false)})).filter(x=>x.plan);
 const incoming=arrivals.filter(end=>!!planGroundArrival(ground,southProfile,home.id,"a320neo",stand,end,home.elevationFt,null,null,null,1,false)).map(end=>end.ident);
 console.log("EDDM D3 stand acceptance:",JSON.stringify({label:r.label,departure:out.map(x=>x.end),arrival:incoming,mode:"mapped pushback"}));
 assert.ok(out.length,"No departure route at "+r.label);
 assert.ok(incoming.length,"No arrival route at "+r.label);
 for(const x of out){assert.equal(x.plan.ground.departure.mode,"pushback");assert.ok(distance(x.plan.ground.departure.reverse[0],stand.position)*1852<.1);}
}

import {getAircraft} from "../src/aircraft.js";
import {standCapacitySuitable} from "../src/gatePlanning.js";
for(const label of ["234","263"]){
 const stand=standCatalog(ground,"EDDM").find(s=>s.label===label);
 assert.ok(stand?.position&&standCapacitySuitable(stand,getAircraft("crj-900"),true),"CRJ900 compatible mapped stand "+label);
 const dep=rankedRunways(runways,null,90,{airport:home,operation:"departure",modelId:"crj-900"}),arr=rankedRunways(runways,null,90,{airport:home,operation:"arrival",modelId:"crj-900"});
 const out=dep.filter(end=>!!planGroundDeparture(ground,{airportPreferences:[]},home.id,"crj-900",stand,end,null,null,null,null,1,false)).map(e=>e.ident);
 const incoming=arr.filter(end=>!!planGroundArrival(ground,{airportPreferences:[]},home.id,"crj-900",stand,end,home.elevationFt,null,null,null,1,false)).map(e=>e.ident);
 console.log("CRJ900 EDDM stand acceptance:",JSON.stringify({label,departure:out,arrival:incoming}));
 assert.ok(out.some(e=>e.startsWith("08"))&&out.some(e=>e.startsWith("26")),"CRJ900 needs departures in both Munich flows at "+label);
 assert.ok(incoming.some(e=>e.startsWith("08"))&&incoming.some(e=>e.startsWith("26")),"CRJ900 needs arrivals in both Munich flows at "+label);
}

// Owner regression: real EDDM D5 stand 233 -> 232, screenshot v57.
// The source parking lead-in meets a curved dead-end taxiway spur.
// Never replace this check with a synthetic straight-line link.

import {planTowRoute} from "../src/groundTow.js";
import {livePose,liveRunwayLimit,runwayBarriers,stepLiveGround} from "../src/liveAircraftGround.js";
import {beginGroundTow,advanceGroundTow} from "../src/groundTow.js";

const towStands=standCatalog(ground,"EDDM"),towSource=towStands.find(s=>s.label==="233"),towTarget=towStands.find(s=>s.label==="232");
assert.ok(towSource?.position&&towTarget?.position,"Real D5 stand geometry required");
const d5Tow=planTowRoute(ground,"a320neo",towSource,towTarget,home);
assert.ok(d5Tow,"EDDM 233 -> 232 must have a mapped runway-free A320neo tow");
assert.equal(d5Tow.paths.length,2);assert.equal(d5Tow.paths[0].reverse,true);assert.equal(d5Tow.paths[1].reverse,false);
assert.ok(distance(livePose(d5Tow.paths[0],0),towSource.position)*1852<.2);
assert.ok(distance(livePose(d5Tow.paths[1],d5Tow.paths[1].length),towTarget.position)*1852<.2);
for(const path of d5Tow.paths)assert.equal(liveRunwayLimit(path,runwayBarriers(ground,home),home,null).distance,path.length);
assert.deepEqual(planTowRoute(ground,"a320neo",d5Tow.source,d5Tow.target,home).paths,d5Tow.paths);
let d5Job=beginGroundTow({status:"Planned",plan:d5Tow,airportId:home.id,aircraftId:1});
for(let i=0;i<1800&&d5Job.stage!=="Complete";i++)d5Job=advanceGroundTow(d5Job,stepLiveGround([d5Job.vehicle],home)[0]);
assert.equal(d5Job.stage,"Complete");assert.ok(distance(d5Job.vehicle.pose,towTarget.position)*1852<.2);
console.log("EDDM D5 owner regression: 233 -> 232, A320neo, mapped pushback and tow completed",Math.round(d5Tow.distanceM),"m");

for(const [a,b] of [["232","233"],["233","234"],["231","232"]]){
 const from=towStands.find(s=>s.label===a),to=towStands.find(s=>s.label===b),plan=planTowRoute(ground,"a320neo",from,to,home);
 assert.ok(plan,"EDDM D5 reverse-past-target route "+a+" -> "+b);
 assert.deepEqual(planTowRoute(ground,"a320neo",plan.source,plan.target,home)?.paths,plan.paths);
 let job=beginGroundTow({status:"Planned",plan,airportId:home.id,aircraftId:1});
 for(let i=0;i<1800&&job.stage!=="Complete";i++)job=advanceGroundTow(job,stepLiveGround([job.vehicle],home)[0]);
 assert.equal(job.stage,"Complete");assert.ok(distance(job.vehicle.pose,to.position)*1852<.2);
 console.log("EDDM D5 reverse-past-target acceptance",a,b,Math.round(plan.distanceM),"m");
}

 // Regression against the actual southern apron, not only synthetic gates.
 // Run both directions, the CRJ model's own dynamics, and the full tow step.
 for(const [a,b] of [["341","342"],["342","341"],["341","343"],["342","343"],["232","233"],["233","232"]]){
  const from=towStands.find(s=>s.label===a),to=towStands.find(s=>s.label===b);
  assert.ok(from?.position&&to?.position,"EDDM CRJ mapped stops "+a+" -> "+b);
  const plan=planTowRoute(ground,"crj-900",from,to,home,true);
  assert.ok(plan,"EDDM CRJ route "+a+" -> "+b);
  let job=beginGroundTow({status:"Planned",plan,airportId:home.id,aircraftId:1});
  for(let n=0;n<1800&&job.stage!=="Complete";n++)job=advanceGroundTow(job,stepLiveGround([job.vehicle],home)[0]);
  assert.equal(job.stage,"Complete");assert.ok(distance(job.vehicle.pose,to.position)*1852<.2);
  console.log("EDDM CRJ900 real-pack stand transfer",a,b,Math.round(plan.distanceM),"m");
 }
