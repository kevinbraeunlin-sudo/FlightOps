// External, read-only replay of a real Munich candidate player CI artifact.
// Usage: node scripts/verify-arrival-clearance-replay.mjs <unpacked artifact directory>
// No fixture save or airport package is embedded in the player or repository.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {nativeDispatcherValidation} from "../src/nativeDispatcherValidation.js";
import {predictedArrivalTaxiPlan} from "../src/progressiveTaxiIn.js";
import {exitPose,exitGroundPath,exitPathProgress} from "../src/progressiveRunwayExit.js";
import {runwayBarriers,liveRunwayLimit,joinLiveGroundPaths} from "../src/liveAircraftGround.js";
import {referenceRunwayLimit} from "../test/helpers/runwayLimitReference.js";
const root=process.argv[2];if(!root)throw Error("Pass the unpacked Munich player evidence directory");
const load=relative=>fs.readFileSync(path.join(root,relative));
const backup=JSON.parse(load("xp-activation-candidates/full-player-setup-backup.json")),runtime=backup.state?.poeOperations;
assert.ok(runtime?.scenario&&runtime?.lifecycle,"Actual saved POE checkpoint required");
const {profile,mappedAirports}=runtime.scenario;
assert.deepEqual(mappedAirports.map(a=>a.icao).sort(),["EDDM","MMMX"]);
const packages=mappedAirports.map(a=>{
 const bytes=load("xp-munich-verification/"+a.icao+".json");
 return {candidate:JSON.parse(bytes),packageSha:createHash("sha256").update(bytes).digest("hex")};
});
const ground=Object.fromEntries(packages.map(({candidate:c})=>[c.airportId,c.pack])),runways=Object.fromEntries(packages.map(({candidate:c})=>[c.airportId,c.runways]));
// Reuse the actual explicit canonical Munich verification context and pinned
// sources; do not activate airports, modify the saved state or operate flights.
const verified=nativeDispatcherValidation(profile,mappedAirports,{ground,runways,nativeValidation:{kind:"canonical-native-verification",packages}});
assert.ok(verified);
const cases=[];
for(const r of Object.values(runtime.lifecycle.records)){
 const {OUT,OFF,ON,IN}=r.actual??{};if(![OUT,OFF,ON,IN].every(Number.isFinite)||!(OUT<=OFF&&OFF<=ON&&ON<=IN))continue;
 const saved=r.arrivalStand?.arrivalPlan,g=r.groundPreview,e=g?.landing?.exit,stand=r.arrivalStand?.stand;
 assert.ok(saved&&e&&stand&&g.taxiIn,"Completed arrival requires saved verified geometry");
 const airport=mappedAirports.find(a=>a.id===r.destinationId),data=ground[airport.id],tail=profile.fleet.find(t=>t.id===r.aircraftId);
 assert.ok(tail&&tail.modelId===saved.modelId);
 // This particular fixture requires the forecast and actual taxi-in to agree.
 // If a later run reassigns the route, use a matching successful fixture.
 assert.deepEqual(saved.exitChain,e.chain);
 assert.equal(saved.standId,g.taxiIn.stand.id);
 assert.deepEqual(saved.directedEdges,g.taxiIn.route.directedEdges);
 const ctx={...verified.context,data,profile:{...profile,homebase:airport}},barriers=runwayBarriers(data,airport),release=exitPose(e,e.durationMs,g.landing.plan.fieldFt);
 cases.push({r,e,stand,tail,airport,ctx,barriers,release,saved});
}
assert.equal(cases.length,4,"Expected the four completed mixed-fleet rotations");
const replay=c=>predictedArrivalTaxiPlan(c.ctx,c.tail,c.r,c.e,c.release,c.barriers,c.stand);
const report=[];
for(const c of cases){
 const result=replay(c);assert.ok(result,"Recorded arrival must remain reachable");
 assert.equal(result.stand.id,c.saved.standId);
 assert.equal(result.handoff,c.saved.handoff);
 assert.deepEqual(result.route.directedEdges,c.saved.directedEdges);
 assert.ok(Math.abs(result.distanceM-c.saved.taxiDistanceM)<.001);
 const check=(p,from)=>assert.deepEqual(liveRunwayLimit(p,c.barriers,c.airport,null,from),referenceRunwayLimit(p,c.barriers,c.airport,null,from));
 for(const from of [0,result.path.length*.23,result.path.length*.71,result.path.length])check(result.path,from);
 if(result.handoff==="rolling"){
  const joined=joinLiveGroundPaths(exitGroundPath(c.e),result.path);assert.ok(joined);
  check(joined,exitPathProgress(c.e,c.e.clearMs));
 }
 report.push({icao:c.airport.icao,modelId:c.tail.modelId,standId:result.stand.id,handoff:result.handoff,edges:result.route.directedEdges.length,distanceM:result.distanceM});
}
const samples=[];
for(let i=0;i<5;i++){
 const start=performance.now();for(const c of cases)assert.ok(replay(c));samples.push(performance.now()-start);
}
console.log(JSON.stringify({cases:report,samplesMs:samples,scope:"Read-only replay of four recorded real-source player arrivals; not full flight or device timing"},null,2));
