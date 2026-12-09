import {fetchStaticPack} from "./staticInfrastructure.js";
import {createAirportDay,createAirportLabEnvironment,enrichLabDestinations} from "./airportLabScenario.js";
import {initPoeAirportLab,advancePoeAirportLab} from "./poeAirportLab.js";
import {RUNWAY_CONDITIONS} from "./progressiveLandingBrake.js";
import {queueGhostWave,processGhostQueue} from "./poeGhostTraffic.js";
import {labWind,DAY_END} from "./airportLabScenario.js";
let lifecycle=null,scenario=null,environment=null,change=true;
self.onmessage=async({data:m})=>{try{
 if(m.type==="init"){
  lifecycle=null;
  const ground=m.cached||await fetchStaticPack(m.airport,m.baseURL,{progress:message=>self.postMessage({progress:message})});
  scenario=enrichLabDestinations(createAirportDay(m.airport,m.runways,m.density??3,m.airportCode),m.arrivalCatalog||{});
  environment=createAirportLabEnvironment(scenario,m.runways,ground,m.arrivalCatalog||{});change=m.change;
  const condition=RUNWAY_CONDITIONS.includes(m.runwayCondition)?m.runwayCondition:"Dry";environment.runwayConditions={[scenario.profile.homebase.id]:condition};scenario.runwayCondition=condition;
  lifecycle=initPoeAirportLab(scenario,environment);
  self.postMessage({ok:true,scenario,ground,lifecycle});
 }else if(m.type==="wave"&&lifecycle){
  try{lifecycle=queueGhostWave(lifecycle,m.command);}catch(e){self.postMessage({ok:true,lifecycle,commandError:String(e?.message||e)});return;}
  processGhostQueue(lifecycle,scenario,{...environment,wall:lifecycle.cursor,winds:{[scenario.profile.homebase.id]:labWind(lifecycle.cursor,change,scenario.profile.homebase.icao)}});
  self.postMessage({ok:true,lifecycle,scenario});
 }else if(m.type==="step"&&lifecycle){
  const target=Math.min(DAY_END,m.target,lifecycle.cursor+3600000);
  const process=()=>processGhostQueue(lifecycle,scenario,{...environment,wall:lifecycle.cursor,winds:{[scenario.profile.homebase.id]:labWind(lifecycle.cursor,change,scenario.profile.homebase.icao)}});
  const serial=lifecycle.ghostSerial;process();
  while(lifecycle.cursor<target){const next=Math.min(target,lifecycle.ghostQueue?.[0]?.at??Infinity);const before=lifecycle.cursor;lifecycle=advancePoeAirportLab(lifecycle,scenario,environment,next,change);if(lifecycle.cursor===before)break;process();}
  self.postMessage({ok:true,lifecycle,...(serial!==lifecycle.ghostSerial?{scenario}: {})});
 }else throw Error("POE test session not initialized");
}catch(e){
 lifecycle=null;self.postMessage({ok:false,error:String(e?.message||e)});
}};
