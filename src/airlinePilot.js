import {measurePerformance} from "./performanceDiagnostics.js";
// Production-shaped POE pilot. Isolated from the persisted legacy dispatcher.
// Fresh airline snapshots only; no movement or timestamps are synthesized.
// This is an integration boundary, NOT an automatic save migration.
import {departuresBetween} from "./scheduledFlights.js";
import {getAircraft} from "./aircraft.js";
import {inspectActivationPack} from "./airportActivation.js";
import {nativeDispatcherValidation} from "./nativeDispatcherValidation.js";
import {initialPoeStandOccupancy} from "./poeStandOccupancy.js";
import {initLiveProgressiveDayFromOccupancy,advanceLiveProgressiveDay,liveLabReport,liveLabMarkers} from "./progressiveLiveLab.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
import {MIN,DAY} from "./dispatchConstants.js";
const clone=x=>JSON.parse(JSON.stringify(x));
export const AIRLINE_PILOT_VERSION=1;
export function airlinePilotScenario(profile,from,to,{rolling=false}={}){
 if(!profile?.homebase||!profile.fleet?.length)throw Error("Choose a homebase and acquire an aircraft first");
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from%LIVE_STEP_MS||to%LIVE_STEP_MS||to<=from||to-from>DAY)throw Error("Invalid pilot horizon");
 // Do not infer actual arrival/parking from legacy planned positions.
 // Existing operating airlines need a separately validated migration.
 if(profile.dispatch?.flights?.length||profile.dispatch?.tails?.some(t=>t.last||t.readyAt>from)||profile.dispatch?.gateState?.occupied?.length||profile.dispatch?.gateState?.reservations?.length)throw Error("Existing operations require a verified migration; pilot requires a fresh airline");
 const p=clone(profile);delete p.dispatch;
 const ids=new Set();
 for(const a of p.fleet){
  if(ids.has(a.id)||!getAircraft(a.modelId)?.marketEligible||!Number.isSafeInteger(a.acquiredAt)||a.acquiredAt>from||!a.location?.id)throw Error("Pilot requires delivered, compatible aircraft");
  ids.add(a.id);
 }
 const dated=departuresBetween(p.routes,from-1,to-1).filter(e=>!(e.r.configuredAt>e.scheduled));
 if(!dated.length&&(!rolling||!p.routes?.some(r=>r.enabled)))throw Error("No active flight in the pilot horizon");
 const mappedAirports=[...new Map([p.homebase,...p.fleet.map(a=>a.location),...(rolling?p.routes.filter(r=>r.enabled):dated.map(e=>e.r)).flatMap(r=>[r.origin,r.destination])].map(a=>[a.id,a])).values()];
 return {profile:p,carriers:Object.fromEntries(p.fleet.map(a=>[a.id,p.airlineIcao])),mappedAirports,from,to,pilotVersion:AIRLINE_PILOT_VERSION,dynamicActivation:true};
}
export function initAirlinePilot(profile,environment,from,to,options={}){
 const scenario=airlinePilotScenario(profile,from,to,options),stands={};
 const native=nativeDispatcherValidation(scenario.profile,scenario.mappedAirports,environment);
 if(environment?.nativeValidation?.kind==="admitted-native-v1")scenario.nativeSourceMode="admitted-native-v1";
 for(const a of scenario.mappedAirports){
  const verified=native?native.stands[a.id]:inspectActivationPack(a,environment?.ground?.[a.id],environment?.runways?.[a.id]);
  // Use only verified positions offered by the supplied environment.
  const offered=environment.stands?.[a.id];
  stands[a.id]=offered?verified.filter(s=>offered.some(o=>o.id===s.id)):verified;
 }
 const occupied=initialPoeStandOccupancy(scenario.profile,from,stands,options.initialOccupied??[],native?.eligible??null);
 const lifecycle=initLiveProgressiveDayFromOccupancy(scenario,occupied,from,to);
 // No fake movement if the initial parking allocator cannot locate a tail.
 return {version:AIRLINE_PILOT_VERSION,scenario,lifecycle};
}
export function advanceAirlinePilot(pilot,environment,requested){
 if(pilot?.version!==AIRLINE_PILOT_VERSION||!Number.isSafeInteger(requested)||requested<pilot.lifecycle.cursor)throw Error("Invalid airline pilot checkpoint");
 const {scenario,lifecycle}=pilot;
 const target=Math.floor(Math.min(requested,scenario.to,lifecycle.cursor+60*MIN)/LIVE_STEP_MS)*LIVE_STEP_MS;
 if(target<=lifecycle.cursor)return pilot;
 if((scenario.nativeSourceMode==="admitted-native-v1")!==(environment?.nativeValidation?.kind==="admitted-native-v1"))throw Error("Native checkpoint source mode changed");
 const native=measurePerformance("poe-native-validation",()=>nativeDispatcherValidation(scenario.profile,scenario.mappedAirports,environment));
 const next=measurePerformance("poe-movement",()=>advanceLiveProgressiveDay(lifecycle,target,{...native?.context,profile:scenario.profile,data:environment.ground[scenario.profile.homebase.id],mappedAirports:scenario.mappedAirports,groundByAirport:environment.ground,dynamicActivation:true,archiveCompletedHistory:environment.archiveCompletedHistory!==false,quietCenterGround:environment.quietCenterGround!==false,environmentAt:at=>({...environment,wall:at,...(environment.frozenTrialWeather?{winds:Object.fromEntries(Object.entries(environment.winds||{}).map(([id,w])=>[id,{...w,observedAt:at,raw:"FROZEN SIMULATION WIND"}]))}: {})})}));
 return {...pilot,lifecycle:next};
}
export function airlinePilotView(pilot){
 const {scenario,lifecycle}=pilot;
 return {at:lifecycle.cursor,report:liveLabReport(lifecycle,scenario),markers:liveLabMarkers(lifecycle,scenario),flights:Object.values(lifecycle.records).map(r=>({routeId:r.routeId,number:r.number,scheduled:r.scheduled,aircraftId:r.aircraftId,originId:r.originId,destinationId:r.destinationId,status:r.status,actual:{...r.actual},reason:r.activationWait??r.groundPreview?.reason??r.reason??null}))};
}
