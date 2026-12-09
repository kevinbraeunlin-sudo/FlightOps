import {fetchStaticPack} from "./staticInfrastructure.js";
import {createAirportDay,createAirportLabEnvironment,enrichLabDestinations,createWorldLabDay,createWorldLabEnvironment} from "./airportLabScenario.js";
import {initPoeAirportLab,advancePoeAirportLab} from "./poeAirportLab.js";
import {RUNWAY_CONDITIONS} from "./progressiveLandingBrake.js";
import {queueGhostWave,processGhostQueue} from "./poeGhostTraffic.js";
import {labWind,DAY_END} from "./airportLabScenario.js";
let lifecycle=null,scenario=null,environment=null,change=true;
self.onmessage=async({data:m})=>{try{
 if(m.type==="init"){
  lifecycle=null;
  const ground=m.cached||await fetchStaticPack(m.airport,m.baseURL,{progress:message=>self.postMessage({progress:message})});
  let packages=null;
  if(m.extra?.length){
   packages={[m.airport.id]:{ground,runways:m.runways}};
   for(const a of m.extra){const g=a.cached||await fetchStaticPack(a.airport,m.baseURL,{progress:message=>self.postMessage({progress:message})});packages[a.airport.id]={ground:g,runways:a.runways};}
   scenario=createWorldLabDay([m.airport,...m.extra.map(a=>a.airport)],packages,m.density??3);environment=createWorldLabEnvironment(scenario,packages);
  }else{scenario=enrichLabDestinations(createAirportDay(m.airport,m.runways,m.density??3,m.airportCode),m.arrivalCatalog||{});environment=createAirportLabEnvironment(scenario,m.runways,ground,m.arrivalCatalog||{});}change=m.change;
  const condition=RUNWAY_CONDITIONS.includes(m.runwayCondition)?m.runwayCondition:"Dry";environment.runwayConditions=Object.fromEntries((scenario.mappedAirports??[scenario.profile.homebase]).map(a=>[a.id,condition]));scenario.runwayCondition=condition;
  lifecycle=initPoeAirportLab(scenario,environment);
  self.postMessage({ok:true,scenario,ground,packages,lifecycle});
 }else if(m.type==="wave"&&lifecycle){
  try{lifecycle=queueGhostWave(lifecycle,m.command);}catch(e){self.postMessage({ok:true,lifecycle,commandError:String(e?.message||e)});return;}
  processGhostQueue(lifecycle,scenario,{...environment,wall:lifecycle.cursor,winds:Object.fromEntries((scenario.mappedAirports??[scenario.profile.homebase]).map(a=>[a.id,labWind(lifecycle.cursor,change,a.icao)]))});
  self.postMessage({ok:true,lifecycle,scenario});
 }else if(m.type==="step"&&lifecycle){
  const target=Math.min(DAY_END,m.target,lifecycle.cursor+3600000);
  const process=()=>processGhostQueue(lifecycle,scenario,{...environment,wall:lifecycle.cursor,winds:Object.fromEntries((scenario.mappedAirports??[scenario.profile.homebase]).map(a=>[a.id,labWind(lifecycle.cursor,change,a.icao)]))});
  const serial=lifecycle.ghostSerial;process();
  while(lifecycle.cursor<target){const next=Math.min(target,lifecycle.ghostQueue?.[0]?.at??Infinity);const before=lifecycle.cursor;lifecycle=advancePoeAirportLab(lifecycle,scenario,environment,next,change);if(lifecycle.cursor===before)break;process();}
  self.postMessage({ok:true,lifecycle,...(serial!==lifecycle.ghostSerial?{scenario}: {})});
 }else throw Error("POE test session not initialized");
}catch(e){
 lifecycle=null;self.postMessage({ok:false,error:String(e?.message||e)});
}};
