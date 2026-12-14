// Real mapped Munich runway exit regression, independent of traffic timing.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {airportRunwayCandidates,offset} from "../src/runwayPlanning.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
import {landingPlan,LANDING_TOUCHDOWN_M} from "../src/progressiveLanding.js";
import {progressiveExitCandidates} from "../src/progressiveRunwayExit.js";
import {chooseRollout} from "../src/progressiveRolloutControl.js";
import {casToTas} from "../src/flightPerformance.js";
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDM")));
const now=Date.UTC(2026,11,14),ground=normalizeStaticPack(JSON.parse(readFileSync(process.argv[2]??"public/infrastructure/EDDM.json","utf8")),home,now),barriers=runwayBarriers(ground,home);
const traffic={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]};
for(const modelId of ["a220-300","a380-800"]){
 const found=new Set();
 for(const direction of [80,260]){
  const env={wall:now,runways:{[home.id]:details.runways[home.id]},winds:{[home.id]:{direction,speedKt:5,observedAt:now}}};
  for(const rw of airportRunwayCandidates(home,direction,"arrival",env,null,modelId)){
   if(found.has(rw.ident)||Math.abs((rw.heading-direction+540)%360-180)>30)continue;
   found.add(rw.ident);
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
 assert.equal(found.size,4,modelId+" four runway directions");
}
