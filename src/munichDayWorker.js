import {initLiveProgressiveDay,advanceLiveProgressiveDay} from "./progressiveLiveLab.js";
import {initProgressiveDay,advanceProgressiveDay} from "./progressiveLifecycleLab.js";
import {fetchStaticPack} from "./staticInfrastructure.js";
import {createAirportDay,createMunichEnvironment,initMunichDay,advanceMunichDay,labReport,labWind,DAY_START,MIN,createTrafficEvidence,collectTrafficEvidence,trafficEvidenceReport} from "./munichDayLab.js";
let lifecycle=null,lifecycleError="",mappedPOE=true,lastReport=null;
let scenario=null,environment=null,dispatch=null,change=true,peak={moving:0,conflicts:0,unlocated:0,footprintMovingPairs:0,footprintParkedPairs:0};
let evidence=createTrafficEvidence();
function report(){collectTrafficEvidence(evidence,dispatch.flights,dispatch.cursor);const result=labReport(scenario,dispatch,dispatch.cursor,environment);peak.moving=Math.max(peak.moving,result.groundMoving);peak.conflicts=Math.max(peak.conflicts,result.conflicts);peak.unlocated=Math.max(peak.unlocated,result.unlocated);peak.footprintMovingPairs=Math.max(peak.footprintMovingPairs,result.footprintMovingPairs);peak.footprintParkedPairs=Math.max(peak.footprintParkedPairs,result.footprintParkedPairs);return {...result,peak:{...peak},trafficEvidence:trafficEvidenceReport(evidence)};}
self.onmessage=async({data:m})=>{try{
 if(m.type==="init"){
  const ground=m.cached||await fetchStaticPack(m.airport,m.baseURL,{progress:message=>self.postMessage({progress:message})});
  scenario=createAirportDay(m.airport,m.runways,m.density??3,m.airportCode);environment=createMunichEnvironment(scenario,m.runways,ground,m.footprints===true);change=m.change;
  dispatch=initMunichDay(scenario,environment,change);peak={moving:0,conflicts:0,unlocated:0,footprintMovingPairs:0,footprintParkedPairs:0};evidence=createTrafficEvidence();
  lifecycle=null;lifecycleError="";try{mappedPOE=m.mappedPOE!==false;lifecycle=mappedPOE?initLiveProgressiveDay(scenario,dispatch,DAY_START,DAY_START+86400000):initProgressiveDay(scenario,DAY_START,DAY_START+86400000);}catch(e){lifecycleError=String(e?.message||e);}
  lastReport=report();self.postMessage({ok:true,scenario,ground,dispatch,report:lastReport,lifecycle,lifecycleError});
 }else if(m.type==="step"&&dispatch){
  const target=Math.min(m.target,dispatch.cursor+60*MIN),previousCursor=dispatch.cursor;
  dispatch=advanceMunichDay(scenario,dispatch,target,environment,change,(d,t)=>{
   // Minute checkpoints are authoritative. Sample diagnostics each minute.
   collectTrafficEvidence(evidence,d.flights,t);
   const v=labReport(scenario,d,t,environment);peak.moving=Math.max(peak.moving,v.groundMoving);peak.conflicts=Math.max(peak.conflicts,v.conflicts);peak.unlocated=Math.max(peak.unlocated,v.unlocated);peak.footprintMovingPairs=Math.max(peak.footprintMovingPairs,v.footprintMovingPairs);peak.footprintParkedPairs=Math.max(peak.footprintParkedPairs,v.footprintParkedPairs);
   if(target-dispatch.cursor>=15*MIN&&(t-DAY_START)%(10*MIN)===0)self.postMessage({progress:"Calculating "+new Date(t).toISOString().slice(11,16)+"Z…"});
  });if(lifecycle&&!lifecycleError)try{lifecycle=mappedPOE?advanceLiveProgressiveDay(lifecycle,target,{profile:scenario.profile,data:environment.ground[scenario.profile.homebase.id],environmentAt:at=>({...environment,wall:at,winds:{[scenario.profile.homebase.id]:labWind(at,change,scenario.profile.homebase.icao)}})}):advanceProgressiveDay(lifecycle,dispatch.cursor);}catch(e){lifecycleError=String(e?.message||e);}
  if(dispatch.cursor!==previousCursor)lastReport=report();self.postMessage({ok:true,dispatch,report:lastReport,lifecycle,lifecycleError});
 }else throw Error("Test session not initialized");
}catch(e){self.postMessage({ok:false,error:String(e?.message||e)});}};
