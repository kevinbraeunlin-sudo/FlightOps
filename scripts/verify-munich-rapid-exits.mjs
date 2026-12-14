// Real mapped Munich runway exit regression, independent of traffic timing.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {airportRunwaySelection,offset} from "../src/runwayPlanning.js";
import {createAirportDay,DAY_START,labWind} from "../src/airportLabScenario.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
import {landingPlan,LANDING_TOUCHDOWN_M} from "../src/progressiveLanding.js";
import {progressiveExitCandidates} from "../src/progressiveRunwayExit.js";
import {chooseRollout} from "../src/progressiveRolloutControl.js";
import {casToTas} from "../src/flightPerformance.js";
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDM")));
const now=DAY_START,ground=normalizeStaticPack(JSON.parse(readFileSync(process.argv[2]??"public/infrastructure/EDDM.json","utf8")),home,now),barriers=runwayBarriers(ground,home);
const traffic={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]};
const runways=details.runways[home.id],scenario=createAirportDay(home,runways,1,"EDDM"),wind=labWind(now,false,"EDDM");
const env={wall:now,runways:{[home.id]:runways},winds:{[home.id]:wind}};
for(const modelId of ["a220-300","a380-800"]){
 const selection=airportRunwaySelection(home,wind.direction,"arrival",env,scenario.profile,modelId);
 assert.ok(selection.restricted&&selection.flow&&selection.runways.length,modelId+" no configured arrival runway");
 const config=scenario.profile.airportPreferences.find(p=>p.airportId===home.id).operatingConfigurations.find(c=>c.flow===selection.flow);
 const enabled=config.runways.filter(r=>r.arrival&&!r.arrivalExcluded?.includes(modelId));
 assert.deepEqual(selection.runways.map(r=>r.ident).sort(),enabled.map(r=>r.end).sort(),modelId+" active arrival permissions");
 for(const rw of selection.runways){
   const plan=landingPlan({runway:rw,destinationId:home.id,fieldFt:home.elevationFt},modelId,home,barriers,"Dry");
   assert.ok(plan,modelId+" "+rw.ident+" landing geometry");
   const pose={...offset(plan.threshold,plan.heading,LANDING_TOUCHDOWN_M/1852),heading:plan.heading,altitudeFt:plan.fieldFt,aglFt:0,groundSpeedKt:casToTas(plan.vappIasKt,plan.fieldFt),airborne:false};
   const l={plan,modelId,stage:"Landing roll",touchdownAt:now,lastAt:now};
   const normal=progressiveExitCandidates(ground,home,barriers,l,pose,[],[],1),extra=normal.some(e=>e.highSpeed)?[]:progressiveExitCandidates(ground,home,barriers,l,pose,[],[],1,"Expedite");
   const candidates=[...normal,...extra],choice=chooseRollout(candidates,traffic,now);
   console.log("EDDM RAPID EXIT",JSON.stringify({modelId,runway:rw.ident,chosen:choice?.decision,candidates:candidates.map(e=>({ref:e.exitRef,node:e.node,rapid:e.highSpeed,entryKt:e.entrySpeedKt,entryM:e.entryAlongM,chain:e.chain.length,clearMs:e.clearMs}))}));
   assert.ok(choice?.exit.highSpeed,modelId+" "+rw.ident+" no verified rapid exit");
 }
}
