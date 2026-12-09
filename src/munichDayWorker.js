import {fetchStaticPack} from "./staticInfrastructure.js";
import {createAirportDay,createAirportLabEnvironment,enrichLabDestinations} from "./airportLabScenario.js";
import {initPoeAirportLab,advancePoeAirportLab} from "./poeAirportLab.js";
import {RUNWAY_CONDITIONS} from "./progressiveLandingBrake.js";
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
 }else if(m.type==="step"&&lifecycle){
  lifecycle=advancePoeAirportLab(lifecycle,scenario,environment,m.target,change);
  self.postMessage({ok:true,lifecycle});
 }else throw Error("POE test session not initialized");
}catch(e){
 lifecycle=null;self.postMessage({ok:false,error:String(e?.message||e)});
}};
