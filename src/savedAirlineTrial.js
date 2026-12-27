import {measurePerformance} from "./performanceDiagnostics.js";
import {validateTowLifecycle} from "./poeGroundTow.js";
import {nativeVerificationSignature} from "./nativeDispatcherValidation.js";
import {validDepartureTug} from "./departureTugService.js";
import {validateSchedule} from "./schedule.js";
// Saved, explicitly isolated airline trial. Never substitutes for production dispatch.
// A trial uses a frozen copy of an airline's original fleet and timetable.
import {initAirlinePilot,advanceAirlinePilot,AIRLINE_PILOT_VERSION} from "./airlinePilot.js";
import {restoreLifecycle,ACTUAL_TURNAROUND} from "./progressiveLifecycle.js";
import {MIN,DAY,flightKey} from "./dispatchConstants.js";
import {extendTrialHorizon,ROLLING_LEAD_MS,MAX_TRIAL_RECORDS} from "./rollingAirlineTrial.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
const copy=x=>JSON.parse(JSON.stringify(x));
const time=x=>Number.isSafeInteger(x)&&x>=Date.UTC(2000,0,1)&&x<=Date.UTC(2100,0,2);
const fail=()=>{throw Error("Invalid saved airline trial");};
export function trialEnvironmentSignature(scenario,environment){
 // Hash the actual supplied geometry and runway catalogue, not a URL or
 // cache timestamp alone. Reordered or changed packs require explicit restart.
 return scenario.mappedAirports.map(a=>{
  const g=environment?.ground?.[a.id],r=environment?.runways?.[a.id];
  if(!g||!Array.isArray(r)||!r.length)throw Error("Missing mapped infrastructure for "+(a.icao||a.ident));
  const signature=[g.features,g.nodes,g.edges,g.graph,r],native=nativeVerificationSignature(a.id,environment);
  if(native)signature.push(native);
  const raw=JSON.stringify(signature);
  let h=2166136261;
  for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619);}
  return [a.id,raw.length,h>>>0];
 });
}
export function startSavedAirlineTrial(profile,environment,at,options={}){
 if(!profile)throw Error("Found an airline first");
 const from=Math.ceil(at/LIVE_STEP_MS)*LIVE_STEP_MS;
 // Explicit new test copy, NOT a reconstruction of current physical aircraft.
 const {dispatch,...original}=profile;
 const pilot=initAirlinePilot(original,environment,from,from+DAY,{rolling:true,...options});
 return {...pilot,trial:true,environmentSignature:trialEnvironmentSignature(pilot.scenario,environment),weather:{winds:copy(environment.winds||{}),runwayConditions:copy(environment.runwayConditions||{})}};
}
export function restoreSavedAirlineTrial(raw,validateProfile){
 if(!raw||raw.trial!==true||raw.version!==AIRLINE_PILOT_VERSION||!raw.scenario||!raw.lifecycle||!Array.isArray(raw.environmentSignature)||!raw.weather)fail();
 const s=raw.scenario,p=validateProfile(s.profile);
 if(!p||p.dispatch||s.assignments!=null||s.pilotVersion!==AIRLINE_PILOT_VERSION||s.dynamicActivation!==true||!time(s.from)||!time(s.to)||s.to<=s.from||(s.to-s.from)%DAY!==0||!Array.isArray(s.mappedAirports)||!s.mappedAirports.length||s.mappedAirports.length>100)fail();
 const airports=new Map(s.mappedAirports.map(a=>[a.id,a])),fleet=new Map(p.fleet.map(a=>[a.id,a])),routes=new Map(p.routes.map(r=>[r.id,r]));
 if(airports.size!==s.mappedAirports.length||!airports.has(p.homebase.id)||s.mappedAirports.some(a=>!Number.isSafeInteger(a.id)||!Number.isFinite(a.lat)||!Number.isFinite(a.lng)))fail();
 if(raw.environmentSignature.length!==airports.size||raw.environmentSignature.some((v,i)=>!Array.isArray(v)||v.length!==3||v[0]!==s.mappedAirports[i].id||!Number.isSafeInteger(v[1])||v[1]<=0||!Number.isSafeInteger(v[2])))fail();
 const l=validateTowLifecycle(restoreLifecycle(raw.lifecycle));
 if(l.groundMode!=="live-outbound"||l.turnaroundMode!==ACTUAL_TURNAROUND||l.cursor<s.from||l.cursor>s.to||l.tails.length!==fleet.size||Object.keys(l.records).length>MAX_TRIAL_RECORDS||l.ghostQueue?.length||l.ghostArchive?.length)fail();
 for(const t of l.tails){
  if(fleet.get(t.id)?.modelId!==t.modelId||t.airportId!=null&&!airports.has(t.airportId)||s.carriers?.[t.id]!==p.airlineIcao)fail();
  for(const d of t.duties){const r=l.records[flightKey(d)];if(!r||r.aircraftId!==t.id)fail();}
 }
 for(const r of Object.values(l.records)){
  const route=r.historicalRoute?validateSchedule(r.historicalRoute):routes.get(r.routeId),g=r.groundPreview;
  if(r.historicalRoute&&(r.historicalRoute.id!==r.routeId||r.actual.IN==null&&r.aircraftId!=null))fail();
  if(r.ghost||!route||r.scheduled<s.from||r.scheduled>=s.to||r.originId!==route.origin.id||r.destinationId!==route.destination.id||r.number!==route.flightNumber||r.aircraftId!=null&&!route.modelIds.includes(fleet.get(r.aircraftId)?.modelId))fail();
  if(g?.pose&&(!Number.isFinite(g.pose.lat)||Math.abs(g.pose.lat)>90||!Number.isFinite(g.pose.lng)||Math.abs(g.pose.lng)>180||!Number.isFinite(g.pose.heading)))fail();
  if(g?.motion&&(!Number.isFinite(g.motion.s)||g.motion.s<0||!Number.isFinite(g.motion.v)||g.motion.v<0||!Number.isFinite(g.motion.end)||g.motion.s>g.motion.end+1e-5))fail();
  if(!validDepartureTug(g,l.cursor))fail();
 }
 return {version:raw.version,trial:true,scenario:{...copy(s),profile:p},lifecycle:l,environmentSignature:copy(raw.environmentSignature),weather:copy(raw.weather)};
}
// Older checkpoints may have a shorter published horizon than the current
// planning lead. Extend repeatedly before computing a movement boundary.
// This preserves the cursor, committed duties and historical milestones.
export function ensureTrialPlanningLead(trial,planningLeadMs=ROLLING_LEAD_MS){
 if(!Number.isSafeInteger(planningLeadMs)||planningLeadMs<ROLLING_LEAD_MS||planningLeadMs>3*DAY)throw Error("Invalid planning lead");
 let next=trial;
 while(next.lifecycle.cursor>=next.scenario.to-planningLeadMs)next=extendTrialHorizon(next);
 return next;
}
export function advanceSavedAirlineTrial(trial,environment,target,{planningLeadMs=ROLLING_LEAD_MS}={}){
 if(!trial?.trial)throw Error("Start an airline trial first");
 if(!Number.isSafeInteger(planningLeadMs)||planningLeadMs<ROLLING_LEAD_MS||planningLeadMs>3*DAY)throw Error("Invalid planning lead");
 if(JSON.stringify(measurePerformance("poe-environment-signature",()=>trialEnvironmentSignature(trial.scenario,environment)))!==JSON.stringify(trial.environmentSignature))throw Error("Airport geometry changed; keep the checkpoint or explicitly restart the trial");
 if(!Number.isSafeInteger(target)||target<trial.lifecycle.cursor)throw Error("Invalid airline trial checkpoint");
 const end=Math.floor(Math.min(target,trial.lifecycle.cursor+60*MIN)/LIVE_STEP_MS)*LIVE_STEP_MS;
 const env={...environment,...trial.weather,frozenTrialWeather:true};
 let next=trial;
 // Split at fixed simulation-time planning boundaries. A long request
 // and several short requests therefore see the same extension state.
 while(true){
  next=measurePerformance("poe-planning-lead",()=>ensureTrialPlanningLead(next,planningLeadMs));
  if(next.lifecycle.cursor>=end)return next;
  const boundary=next.scenario.to-planningLeadMs;
  const before=next.lifecycle.cursor;
  next=advanceAirlinePilot(next,env,Math.min(end,boundary));
  if(next.lifecycle.cursor<=before)throw Error("Trial checkpoint made no progress");
 }
}
