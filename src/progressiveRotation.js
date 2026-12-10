import {remainingDepartureCoverage} from "./fleetCoverage.js";
// POE-01: planning only. No path, weather, gate reservation or operational clearance.
// Input snapshot is read-only. UTC horizon <= 7 days, actual active rotations frozen.
import {MIN,DAY,flightKey} from "./dispatchConstants.js";
import {departuresBetween} from "./scheduledFlights.js";
import {getAircraft} from "./aircraft.js";
import {distanceNm,blockTimePrediction} from "./schedule.js";
import {turnaroundPrediction} from "./groundTiming.js";
export const ROTATION_PLAN_VERSION=1;
export function planProgressiveRotations(profile,checkpoint,from,to,{previous=[],fixedAssignments=null,projectedTails=null}={}){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from||to-from>7*DAY||checkpoint&&from<checkpoint.cursor)throw Error("Invalid rotation horizon");
 const fleet=profile.fleet||[],actual=new Map((checkpoint?.tails||[]).map(t=>[t.id,t]));
 const committed=new Set((checkpoint?.flights||[]).filter(f=>f.aircraftId!=null).map(flightKey));
 for(const t of actual.values())if(t.last?.aircraftId!=null)committed.add(flightKey(t.last));
 const byPrevious=new Map(previous.map(f=>[flightKey(f),f]));
 const projected=projectedTails==null?null:new Map(projectedTails.map(t=>[t.id,t]));
 const tails=fleet.flatMap(a=>{
  const model=getAircraft(a.modelId),t=actual.get(a.id);
  if(!model||t?.last?.groundArrival?.blocked)return [];
  if(projected){const x=projected.get(a.id);return x&&Number.isFinite(x.readyAt)&&x.airportId!=null?[{a,model,airportId:x.airportId,ready:Math.max(from,a.acquiredAt,x.readyAt),previousRoute:x.previousRoute??null}]:[];}
  // Legacy snapshot's location is the destination of an in-progress leg.
  // Never reuse it until actual estimated arrival plus full applicable service.
  const ready=Math.max(from,a.acquiredAt,t?.readyAt??from,t?.last?.arrival??from,
   t?.service?t.readyAt+t.service.preparationMinutes*MIN:from);
  return [{a,model,airportId:(t?.location||a.location).id,ready,previousRoute:t?.last?.routeId??null}];
 });
 const rows=[];
 const events=departuresBetween(profile.routes,from-1,to-1);
 for(const [index,{r,scheduled}] of events.entries()){
  const key=flightKey({routeId:r.id,scheduled});
  if(committed.has(key)||r.configuredAt>scheduled)continue;
  const old=byPrevious.get(key),linked=r.predecessorId??r.returnOfId??null;
  const distance=distanceNm(r.origin,r.destination),fixed=fixedAssignments?.[r.id];
  const options=tails.filter(t=>t.airportId===r.origin.id&&t.ready<=scheduled&&r.modelIds.includes(t.a.modelId)&&(!Number.isFinite(t.model.rangeNm)||distance<=t.model.rangeNm)&&(fixed==null||fixed===t.a.id));
  const preferred=old?.number===r.flightNumber&&old.originId===r.origin.id&&old.destinationId===r.destination.id?old.aircraftId:null;
  const coverage=new Map();
  if(!fixedAssignments&&new Set(options.map(t=>t.a.modelId)).size>1){
   const remaining=[];
   for(let i=index+1;i<events.length&&events[i].scheduled<=scheduled+90*MIN&&remaining.length<64;i++){
    const {r:q,scheduled:at}=events[i];
    if(q.origin.id!==r.origin.id||q.configuredAt>at||committed.has(flightKey({routeId:q.id,scheduled:at})))continue;
    const nm=distanceNm(q.origin,q.destination);
    const ids=tails.filter(t=>t.airportId===q.origin.id&&t.ready<=at&&q.modelIds.includes(t.a.modelId)&&(!Number.isFinite(t.model.rangeNm)||nm<=t.model.rangeNm)).map(t=>t.a.id);
    if(ids.length)remaining.push(ids);
   }
   for(const t of options)coverage.set(t.a.id,remainingDepartureCoverage(remaining,t.a.id));
  }
  options.sort((a,b)=>(coverage.get(b.a.id)??0)-(coverage.get(a.a.id)??0)||Number(b.a.id===preferred)-Number(a.a.id===preferred)||Number(linked!=null&&b.previousRoute===linked)-Number(linked!=null&&a.previousRoute===linked)||a.ready-b.ready||a.a.id-b.a.id);
  const t=options[0],row={routeId:r.id,number:r.flightNumber,scheduled,originId:r.origin.id,destinationId:r.destination.id,aircraftId:t?.a.id??null,status:t?"planned":"unassigned"};
  if(t){
   const block=r.blockMinutes??blockTimePrediction(r.origin,r.destination,[t.a.modelId],profile.blockHistory||[]).minutes;
   const turn=turnaroundPrediction(r.destination.id,[t.a.modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes;
   if(!Number.isFinite(block)||block<=0||!Number.isFinite(turn)||turn<0)throw Error("Invalid planning estimate");
   row.estimatedArrival=scheduled+Math.round(block*MIN);
   row.estimatedReady=row.estimatedArrival+Math.round(turn*MIN);
   t.airportId=r.destination.id;t.ready=row.estimatedReady;t.previousRoute=r.id;
  }else row.reason="No compatible tail ready at scheduled origin";
  rows.push(row);
 }
 return {version:ROTATION_PLAN_VERSION,from,to,rows};
}
