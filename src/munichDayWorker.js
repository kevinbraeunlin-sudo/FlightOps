import {initLiveProgressiveDay,advanceLiveProgressiveDay} from "./progressiveLiveLab.js";
import {initProgressiveDay,advanceProgressiveDay} from "./progressiveLifecycleLab.js";
import {fetchStaticPack} from "./staticInfrastructure.js";
import {createAirportDay,createMunichEnvironment,initMunichDay,advanceMunichDay,labReport,labWind,DAY_START,DAY_END,MIN,createTrafficEvidence,collectTrafficEvidence,trafficEvidenceReport} from "./munichDayLab.js";
import {initLabEngines,stepLabEngines,labCursor,labMode} from "./labEngineMode.js";
let engines=null,scenario=null,environment=null,change=true,lastReport=null;
const emptyPeak=()=>({moving:0,conflicts:0,unlocated:0,footprintMovingPairs:0,footprintParkedPairs:0});
let peak=emptyPeak(),evidence=createTrafficEvidence();
function sample(dispatch){
 collectTrafficEvidence(evidence,dispatch.flights,dispatch.cursor);
 const result=labReport(scenario,dispatch,dispatch.cursor,environment);
 peak.moving=Math.max(peak.moving,result.groundMoving);
 peak.conflicts=Math.max(peak.conflicts,result.conflicts);
 peak.unlocated=Math.max(peak.unlocated,result.unlocated);
 peak.footprintMovingPairs=Math.max(peak.footprintMovingPairs,result.footprintMovingPairs);
 peak.footprintParkedPairs=Math.max(peak.footprintParkedPairs,result.footprintParkedPairs);
 return {...result,peak:{...peak},trafficEvidence:trafficEvidenceReport(evidence)};
}
function reply(extra={}){
 self.postMessage({ok:true,...extra,...engines,cursor:labCursor(engines),report:lastReport});
}
self.onmessage=async({data:m})=>{try{
 if(m.type==="init"){
  engines=null;labMode(m.mode);
  // Scripted lifecycle has no mapped motion or airport-pack dependency.
  const ground=m.mode==="scripted"?null:m.cached||await fetchStaticPack(m.airport,m.baseURL,{progress:message=>self.postMessage({progress:message})});
  scenario=createAirportDay(m.airport,m.runways,m.density??3,m.airportCode);
  environment=ground?createMunichEnvironment(scenario,m.runways,ground,m.footprints===true):null;
  change=m.change;peak=emptyPeak();evidence=createTrafficEvidence();lastReport=null;
  engines=initLabEngines(m.mode,{
   initLegacy:()=>initMunichDay(scenario,environment,change),
   initLive:seed=>initLiveProgressiveDay(scenario,seed,DAY_START,DAY_END),
   initScripted:()=>initProgressiveDay(scenario,DAY_START,DAY_END)
  });
  if(engines.dispatch)lastReport=sample(engines.dispatch);
  reply({scenario,ground});
 }else if(m.type==="step"&&engines){
  const before=engines.dispatch?.cursor;
  engines=stepLabEngines(engines,m.target,DAY_END,{
   advanceLegacy:(dispatch,target)=>advanceMunichDay(scenario,dispatch,target,environment,change,(d,t)=>{
    collectTrafficEvidence(evidence,d.flights,t);
    const v=labReport(scenario,d,t,environment);
    peak.moving=Math.max(peak.moving,v.groundMoving);peak.conflicts=Math.max(peak.conflicts,v.conflicts);peak.unlocated=Math.max(peak.unlocated,v.unlocated);peak.footprintMovingPairs=Math.max(peak.footprintMovingPairs,v.footprintMovingPairs);peak.footprintParkedPairs=Math.max(peak.footprintParkedPairs,v.footprintParkedPairs);
    if(target-dispatch.cursor>=15*MIN&&(t-DAY_START)%(10*MIN)===0)self.postMessage({progress:"Calculating "+new Date(t).toISOString().slice(11,16)+"Z…"});
   }),
   advanceLive:(lifecycle,target)=>advanceLiveProgressiveDay(lifecycle,target,{profile:scenario.profile,data:environment.ground[scenario.profile.homebase.id],environmentAt:at=>({...environment,wall:at,winds:{[scenario.profile.homebase.id]:labWind(at,change,scenario.profile.homebase.icao)}})}),
   advanceScripted:advanceProgressiveDay
  });
  if(engines.dispatch&&engines.dispatch.cursor!==before)lastReport=sample(engines.dispatch);
  reply();
 }else throw Error("Test session not initialized");
}catch(e){
 // A failed session cannot advance or silently switch engines. Restart explicitly.
 engines=null;self.postMessage({ok:false,error:String(e?.message||e)});
}};
