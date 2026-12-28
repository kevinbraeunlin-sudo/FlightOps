import {transition,gameTime} from "./clockCore.js";
import {runBoundedReplay} from "./adaptiveCheckpoint.js";
import {countPerformance} from "./performanceDiagnostics.js";
import {replayPriority} from "./dispatchPresentation.js";
import {operationsAuthority} from "./operationsAuthority.js";
import {playerAction} from "./playerOperations.js";
import {previewAirportTaxi} from "./airportReview.js";
import {dispatchForecast,dispatchPreparationForecast} from "./dispatcher.js";
import {weeklyAircraftRotation} from "./weeklyRotation.js";
// These operations are pure with respect to the local save. Only the storage
// transaction on the UI side may commit a revision.
export function runSimulationJob(job,environment=null){
 switch(job.type){
  case "action":{
   // Replay actual elapsed departures first. The expensive optional 24-hour
   // assignment projection is refreshed on the next ordinary checkpoint.
   const authority=operationsAuthority(job.state);
   if(job.adaptiveReplay!==undefined){
    if(job.player!==true||job.action.type!=="syncDispatcher"||authority.kind!=="poe")throw Error("Adaptive replay requires automatic POE synchronization");
    const action=playerAction(job.state,job.action);
    return runBoundedReplay(job.state,gameTime(job.state,job.wall),job.adaptiveReplay,s=>transition(s,action,job.wall,environment),{onSlice:()=>countPerformance("poe-replay-slices")});
   }
   const replay=job.action.type==="syncDispatcher"&&authority.kind==="legacy"&&replayPriority(authority.cursor,gameTime(job.state,job.wall));
   return transition(job.state,job.player?playerAction(job.state,job.action):job.action,job.wall,replay&&environment?.persistAssignments?{...environment,persistAssignments:false}:environment);
  }
  case "forecast":{
   const p=job.profile,d=p?.dispatch;
   if(!d||Object.keys(d.groundTows??{}).length||job.now<d.cursor||d.cursor<Math.floor(job.now/60000)*60000)return {preparation:[],forecast:[]};
   const at=Math.max(d.cursor,Math.floor(job.now/60000)*60000);
   return {preparation:job.includePreparation===false?[]:dispatchPreparationForecast(p,d,at,environment),forecast:job.full?dispatchForecast(p,d,at,26,environment):[]};
  }
  case "airport-review":return previewAirportTaxi(job.request,environment?.ground?.[job.request.airport.id]);
  case "week":return weeklyAircraftRotation(job.profile,job.aircraftId,job.now,{calendar:true});
  default:throw Error("Unknown simulation job");
 }
}
// Ground packages are large. Send them only on first use or replacement.
// A job receives precisely the same set of packages as its environment.
export function groundDelta(previous,ground){
 const patch={},ids=Object.keys(ground||{});
 for(const id of ids)if(previous.get(id)!==ground[id])patch[id]=ground[id];
 return {ids,patch};
}
export function applyGroundDelta(cache,delta){
 const ids=new Set(delta.ids);
 for(const id of cache.keys())if(!ids.has(id))cache.delete(id);
 for(const [id,data] of Object.entries(delta.patch))cache.set(id,data);
 return Object.fromEntries([...cache].filter(([id])=>ids.has(id)));
}
export function rememberGround(previous,ground){previous.clear();for(const [id,data] of Object.entries(ground||{}))previous.set(id,data);}

// Native procedure metadata shares the exact ground package transported
// through the existing worker delta. Rebind only at this transport boundary.
// Reject a mismatched caller before stripping the source object.
export function splitNativeWorkerEnvironment(environment){
 if(environment?.nativeValidation==null)return environment;
 const v=environment.nativeValidation;
 if(!Array.isArray(v.packages))throw Error("Invalid native worker packages");
 return {...environment,nativeValidation:{...v,packages:v.packages.map(item=>{
  const c=item.candidate;
  if(!c||!c.pack||environment.ground?.[c.airportId]!==c.pack)throw Error("Native worker ground identity mismatch");
  const {pack,...metadata}=c;return {...item,candidate:metadata};
 })}};
}
export function bindNativeWorkerEnvironment(environment){
 if(environment?.nativeValidation==null)return environment;
 const v=environment.nativeValidation;
 if(!Array.isArray(v.packages))throw Error("Invalid native worker packages");
 return {...environment,nativeValidation:{...v,packages:v.packages.map(item=>{
  const c=item.candidate,pack=environment.ground?.[c?.airportId];
  if(!pack||pack.source!=="x-plane-apt.dat"||pack.airportId!==c.airportId||pack.code!==c.icao||Object.hasOwn(c,"pack"))throw Error("Native worker ground unavailable or mismatched");
  return {...item,candidate:{...c,pack}};
 })}};
}
