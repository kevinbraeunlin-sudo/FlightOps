// QA-only replay of the actual public legacy airport geometry; never imported by the player.
// No owner save, registrations, financial or schedule data are stored.
// This is a departure-planner replay, not an end-to-end checkpoint benchmark.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {airportGeometrySignature} from "../src/airportGeometrySignature.js";
import {prepareProgressiveGround,verifiedDepartureHandoff,finishProgressivePushback} from "../src/progressiveGround.js";
import {planGroundDeparture,planGroundDepartureVerified} from "../src/groundMovement.js";
import {airportRunwaySelection,bearing} from "../src/runwayPlanning.js";
import {runwayBarriers,liveGroundPath,livePose,liveRunwayLimit} from "../src/liveAircraftGround.js";
import {createFailedDepartureMemo} from "../src/failedDepartureMemo.js";
import {capturePerformance} from "../src/performanceDiagnostics.js";
const f=JSON.parse(readFileSync(new URL("../test/fixtures/mmmx-legacy-gate67-geometry.json",import.meta.url),"utf8"));
const {ground,runways,parked,current,origin,destination,wind}=f;
const modelId="787-9",at=Date.UTC(2026,11,24,9,15,3),route={id:1,origin,destination};
const profile={homebase:origin,routes:[route],airportPreferences:[{airportId:origin.id,stands:[],taxiRoutes:[],aircraftGateRules:[{modelId,standIds:[parked.id]}],operatingConfigurations:[{flow:"05",name:"05 Ops",runways:[{end:"05L",departure:true,arrival:true},{end:"05R",departure:true,arrival:true},{end:"23L",departure:false,arrival:false},{end:"23R",departure:false,arrival:false}]}]}]};
const environmentAt=t=>({wall:t,winds:{[origin.id]:{...wind,observedAt:t,raw:"FROZEN SIMULATION WIND"}},runways:{[origin.id]:runways},stands:{[origin.id]:[current]},ground:{[origin.id]:ground},frozenTrialWeather:true});
const signature=airportGeometrySignature(origin.id,ground,runways);
assert.deepEqual(signature,f.signature,"exact exported ground/runway signature");
assert.equal(ground.source,"https://download.geofabrik.de/north-america/mexico/mexico-latest.osm.pbf");
assert.equal(parked.id,"way/514065005");assert.equal(current.id,parked.id);
const ctx={data:ground,profile,environmentAt,dynamicActivation:true,failedDepartureMemo:createFailedDepartureMemo()};
const selection=airportRunwaySelection(origin,bearing(origin,destination),"departure",environmentAt(at),profile,modelId);
assert.deepEqual(selection.runways.map(r=>r.ident).sort(),["05L","05R"]);
const begin=performance.now();
const replay=capturePerformance(()=>prepareProgressiveGround(ctx,route,modelId,parked,at,{runways:{},entries:{}}));
const elapsedMs=performance.now()-begin;
const g=replay.value;
const barriers=runwayBarriers(ground,origin),details=[];
for(const runway of selection.runways){
 const start=performance.now();
 const base=planGroundDeparture(ground,profile,origin.id,modelId,parked,runway,null,route.id,[],at,1,false,null);
 const baseMs=performance.now()-start;
 let examined=0,accepted=0;
 const t=performance.now();
 const verified=planGroundDepartureVerified(ground,profile,origin.id,modelId,parked,runway,route.id,probe=>{
  examined++;const ok=verifiedDepartureHandoff(ground,origin,modelId,parked,runway,probe,barriers);if(ok)accepted++;return ok;
 });
 details.push({runway:runway.ident,baseFound:!!base,baseMode:base?.ground?.departure?.mode??null,baseMs:Math.round(baseMs),verifiedFound:!!verified,examined,accepted,verifiedMs:Math.round(performance.now()-t)});
}
assert.deepEqual(airportGeometrySignature(origin.id,ground,runways),signature,"geometry unchanged");
console.log(JSON.stringify({signature,source:ground.source,scope:"production departure planner with equivalent isolated 787-9 gate/runway preferences and no queue",stage:g.stage,reason:g.reason??null,elapsedMs:Math.round(elapsedMs),counts:replay.counts??{},details},null,2));
assert.equal(g.stage,"Pushback","extended mapped branch must produce a valid pushback");
const path=liveGroundPath(g.reverse,modelId,g.speedKt,true),first=livePose(path,0),limit=liveRunwayLimit(path,barriers,origin,null,0,true);
assert.equal(limit.kind,"pushback complete");assert.equal(limit.distance,path.length);
assert.ok(Math.abs((first.heading-parked.heading+540)%360-180)<=5);
const done=finishProgressivePushback(ctx,route,modelId,g,g.endsAt,{runways:{},entries:{}});
console.log(JSON.stringify({releaseStage:done.stage,reason:done.reason??null,reversePoints:g.reverse.length,reverseM:path.length,release:done.release,taxiPoints:done.taxi?.points?.length},null,2));
assert.equal(done.stage,"Taxi route ready");
const taxi=liveGroundPath(done.taxi.points,modelId,done.taxi.speedKt),taxiLimit=liveRunwayLimit(taxi,barriers,origin,done.taxi.runwayEnd);
assert.ok(["holding point","runway crossing required"].includes(taxiLimit.kind));assert.ok(taxiLimit.distance>.1);
