import {remainingDepartureCoverage} from "./fleetCoverage.js";
import {aircraftFitsRoute,linkedPredecessor,assignmentComparator} from "./assignmentPolicy.js";
// POE-01: planning only. No path, weather, gate reservation or operational clearance.
// Input snapshot is read-only. UTC horizon <= 7 days, actual active rotations frozen.
import {MIN,DAY,flightKey} from "./dispatchConstants.js";
import {departuresBetween} from "./scheduledFlights.js";
import {getAircraft} from "./aircraft.js";
import {distanceNm,blockTimePrediction,requiredWeekdayType} from "./schedule.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {hubRotationPairs,isHubDuty} from "./hubRotationPairs.js";
export const ROTATION_PLAN_VERSION=1;
// A bounded estimated delay, not permission to move or cancel a flight.
export const MAX_PROJECTED_CONNECTION_DELAY=6*60*MIN;
export function planProgressiveRotations(profile,checkpoint,from,to,{previous=[],fixedAssignments=null,projectedTails=null,allowProjectedDelay=false,onlyFlightKeys=null,strictHub=false}={}){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from||to-from>7*DAY||checkpoint&&from<checkpoint.cursor)throw Error("Invalid rotation horizon");
 const fleet=profile.fleet||[],actual=new Map((checkpoint?.tails||[]).map(t=>[t.id,t]));
 const committed=new Set((checkpoint?.flights||[]).filter(f=>f.aircraftId!=null).map(flightKey));
 for(const t of actual.values())if(t.last?.aircraftId!=null)committed.add(flightKey(t.last));
 const byPrevious=new Map(previous.map(f=>[flightKey(f),f]));
 const projected=projectedTails==null?null:new Map(projectedTails.map(t=>[t.id,t]));
 const tails=fleet.flatMap(a=>{
  const model=getAircraft(a.modelId),t=actual.get(a.id);
  if(!model||t?.last?.groundArrival?.blocked)return [];
  if(projected){const x=projected.get(a.id);return x&&Number.isFinite(x.readyAt)&&x.airportId!=null?[{a,model,airportId:x.airportId,ready:Math.max(from,a.acquiredAt,x.readyAt),previousRoute:x.previousRoute??null,previousScheduled:x.previousScheduled??null}]:[];}
  // Legacy snapshot's location is the destination of an in-progress leg.
  // Never reuse it until actual estimated arrival plus full applicable service.
  const ready=Math.max(from,a.acquiredAt,t?.readyAt??from,t?.last?.arrival??from,
   t?.service?t.readyAt+t.service.preparationMinutes*MIN:from);
  return [{a,model,airportId:(t?.location||a.location).id,ready,previousRoute:t?.last?.routeId??null,previousScheduled:t?.last?.scheduled??null}];
 });
 const rows=[],pairs=strictHub?hubRotationPairs(profile,from,to):null;
 const events=departuresBetween(profile.routes,from-1,to-1);
 for(const [index,{r,scheduled}] of events.entries()){
  const key=flightKey({routeId:r.id,scheduled});
  if(committed.has(key)||r.configuredAt>scheduled||onlyFlightKeys&&!onlyFlightKeys.has(key))continue;
  const old=byPrevious.get(key),linked=linkedPredecessor(r);
  const distance=distanceNm(r.origin,r.destination),fixed=fixedAssignments?.[r.id];
  const hubDuty=strictHub&&isHubDuty(profile,r),isReturn=hubDuty&&r.origin.id!==profile.homebase.id;
  const pair=hubDuty?(isReturn?pairs.returns.get(key):pairs.outbound.get(key)):null;
  const required=isReturn?requiredWeekdayType(pair?.outbound,pair?.outScheduled):requiredWeekdayType(r,scheduled);
  const compatible=tails.filter(t=>{
   if(required&&t.a.modelId!==required)return false;
   if(t.airportId!==r.origin.id||!aircraftFitsRoute(r,t.a.modelId,t.model,distance)||fixed!=null&&fixed!==t.a.id)return false;
   if(!hubDuty)return true;
   if(!pair)return false;
   if(isReturn)return t.previousRoute===pair.outbound.id&&t.previousScheduled===pair.outScheduled;
   return !committed.has(pair.returnKey)&&aircraftFitsRoute(pair.returnRoute,t.a.modelId,t.model,distanceNm(pair.returnRoute.origin,pair.returnRoute.destination));
  });
  const onTime=compatible.filter(t=>t.ready<=scheduled);
  // Only a preceding dated duty can supply a predicted late connection.
  // Never borrow a tail from a different airport, a later rotation, or an
  // unknown/blocked projection. On-time alternatives always take priority.
  const delayed=!onTime.length&&allowProjectedDelay&&!fixedAssignments&&!required;
  // Linked return stays with its incoming tail even when turnaround is late.
  const options=isReturn?compatible:onTime.length?onTime:delayed?compatible.filter(t=>Number.isFinite(t.previousScheduled)&&t.previousScheduled<scheduled&&scheduled-t.previousScheduled<=DAY&&t.ready<=scheduled+MAX_PROJECTED_CONNECTION_DELAY):[];
  const preferred=old?.number===r.flightNumber&&old.originId===r.origin.id&&old.destinationId===r.destination.id?old.aircraftId:null;
  const coverage=new Map();
  if(!isReturn&&!delayed&&!fixedAssignments&&new Set(options.map(t=>t.a.modelId)).size>1){
   const remaining=[];
   for(let i=index+1;i<events.length&&events[i].scheduled<=scheduled+90*MIN&&remaining.length<64;i++){
    const {r:q,scheduled:at}=events[i];
    if(q.origin.id!==r.origin.id||q.configuredAt>at||committed.has(flightKey({routeId:q.id,scheduled:at})))continue;
    const nm=distanceNm(q.origin,q.destination);
    const nextRequired=requiredWeekdayType(q,at);
    const ids=tails.filter(t=>t.airportId===q.origin.id&&t.ready<=at&&(!nextRequired||t.a.modelId===nextRequired)&&aircraftFitsRoute(q,t.a.modelId,t.model,nm)).map(t=>t.a.id);
    if(ids.length)remaining.push(ids);
   }
   for(const t of options)coverage.set(t.a.id,remainingDepartureCoverage(remaining,t.a.id));
  }
  options.sort(assignmentComparator({id:t=>t.a.id,ready:t=>t.ready,coverage,preferredId:preferred,linkedRoute:linked,previousRoute:t=>t.previousRoute,readyFirst:delayed}));
  const t=options[0],row={routeId:r.id,number:r.flightNumber,scheduled,originId:r.origin.id,destinationId:r.destination.id,aircraftId:t?.a.id??null,status:t?"planned":"unassigned"};
  if(required)row.requiredModelId=required;
  if(pair){row.hubOutboundKey=pair.outKey;row.hubReturnKey=pair.returnKey;}
  if(t){
   const block=r.blockMinutes??blockTimePrediction(r.origin,r.destination,[t.a.modelId],profile.blockHistory||[]).minutes;
   const turn=turnaroundPrediction(r.destination.id,[t.a.modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes;
   if(!Number.isFinite(block)||block<=0||!Number.isFinite(turn)||turn<0)throw Error("Invalid planning estimate");
   const estimatedDeparture=Math.max(scheduled,t.ready);
   if(allowProjectedDelay){row.estimatedDeparture=estimatedDeparture;if(t.previousRoute!=null&&Number.isFinite(t.previousScheduled))row.plannedPredecessorKey=flightKey({routeId:t.previousRoute,scheduled:t.previousScheduled});}
   row.estimatedArrival=estimatedDeparture+Math.round(block*MIN);
   row.estimatedReady=row.estimatedArrival+Math.round(turn*MIN);
   t.airportId=r.destination.id;t.ready=row.estimatedReady;t.previousRoute=r.id;t.previousScheduled=scheduled;
  }else row.reason=hubDuty&&!pair?"No unique linked hub rotation for this date":isReturn?"Waiting for assigned aircraft of the linked outbound flight":required?"Required aircraft type "+required+" unavailable at scheduled departure. Review fleet or change the weekday type.":"No compatible tail ready at scheduled origin";
  rows.push(row);
 }
 return {version:ROTATION_PLAN_VERSION,from,to,rows};
}
