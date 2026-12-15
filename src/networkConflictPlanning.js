// Airline-wide read-only review of the SAME dated plan used by POE.
// Do not create a second dispatcher, move aircraft, or modify reservations.
import {departuresBetween} from "./scheduledFlights.js";
import {hubRotationPairs,isHubDuty,startupReturnGap} from "./hubRotationPairs.js";
import {flightKey,DAY} from "./dispatchConstants.js";
import {requiredWeekdayType} from "./schedule.js";
const finite=Number.isFinite;
export function networkConflictReview(profile,source,from,to=from+7*DAY){
 const events=departuresBetween(profile.routes||[],from-1,to-1).filter(({r,scheduled})=>!(r.configuredAt>scheduled));
 const records=new Map((source.records||[]).map(r=>[flightKey(r),r])),routes=new Map((profile.routes||[]).map(r=>[r.id,r])),fleet=new Map((profile.fleet||[]).map(a=>[a.id,a]));
 const pairs=hubRotationPairs(profile,from,to),startupPairs=hubRotationPairs(profile,from,to,{ignoreConfiguredAt:true}),issues=[],seen=new Set(),covered=new Set();
 const emit=(r,scheduled,kind,reason,record,pair)=>{
  const key=flightKey({routeId:r.id,scheduled}),root=pair?.outKey??key,dedup=root+":"+kind;
  if(seen.has(dedup))return;seen.add(dedup);
  const preferred=pair?.outbound??r,required=record?.requiredModelId??requiredWeekdayType(preferred,pair?.outScheduled??scheduled);
  issues.push({key,routeId:r.id,editRouteId:preferred.returnOfId??preferred.id,number:r.flightNumber,origin:r.origin,destination:r.destination,scheduled,kind,reason,modelIds:required?[required]:preferred.modelIds,registration:fleet.get(record?.aircraftId)?.registration??null,projected:!source.active||!!record?.availabilityProjection});
 };
 for(const {r,scheduled} of events){
  const key=flightKey({routeId:r.id,scheduled}),record=records.get(key),hub=isHubDuty(profile,r),pair=hub?(pairs.outbound.get(key)??pairs.returns.get(key)):null;
  if(record?.actual?.IN!=null){covered.add(key);continue;}
  if(hub&&!pair){if(record&&startupReturnGap(record,pair,startupPairs.returns.get(key),source.startedAt,records))continue;emit(r,scheduled,"rotation","No unique linked outbound and return for this date.",record);continue;}
  if(!record){emit(r,scheduled,"unknown",source.uncertain||scheduled>=source.until?"Outside reliable planning horizon.":"No dated planning record available.",null,pair);continue;}
  if(record.aircraftId==null){const unknown=source.uncertain||record.availabilityProjection&&source.projectionIncomplete;emit(r,scheduled,unknown?"unknown":"aircraft",unknown?"Aircraft projection incomplete.":record.reason??"No aircraft assigned at the scheduled time.",record,pair);continue;}
  if(record.status==="blocked"||record.status==="Ground issue"||record.status==="Rotation blocked"||record.groundPreview?.stage==="Blocked"){emit(r,scheduled,"ground",record.reason??"Assigned aircraft has a ground or rotation blocker.",record,pair);continue;}
  const required=record.requiredModelId??requiredWeekdayType(pair?.outbound??r,pair?.outScheduled??scheduled);
  const a=fleet.get(record.aircraftId);
  if(!a||required&&a.modelId!==required||!r.modelIds.includes(a.modelId)){emit(r,scheduled,"type","Assigned aircraft does not match the permitted type.",record,pair);continue;}
  if(pair){
   const otherKey=key===pair.outKey?pair.returnKey:pair.outKey,other=records.get(otherKey);
   if(other&&other.aircraftId==null){const unknown=source.uncertain||other.availabilityProjection&&source.projectionIncomplete;emit(r,scheduled,unknown?"unknown":"aircraft",unknown?"Linked aircraft projection incomplete.":"Linked leg has no assigned aircraft.",record,pair);continue;}
   if(other&&other.aircraftId!==record.aircraftId){emit(r,scheduled,"rotation","Linked leg does not use the same aircraft.",record,pair);continue;}
   if(!other){emit(r,scheduled,"unknown","Linked leg is not in the available forecast.",record,pair);continue;}
  }
  const etd=record.expectedDeparture??record.estimatedDeparture??scheduled;
  if(record.actual?.OUT==null&&etd>scheduled){emit(r,scheduled,"delay","Estimated departure "+Math.ceil((etd-scheduled)/60000)+" min after schedule.",record,pair);continue;}
  covered.add(key);
 }
 // Independent integrity check of dated assigned intervals, including full
 // destination turnaround. Only known finite estimates are compared.
 const byTail=new Map();
 for(const r of records.values()){
  if(r.aircraftId==null||r.actual?.IN!=null||r.scheduled>=to)continue;
  const start=r.actual?.OUT??r.expectedDeparture??r.estimatedDeparture??r.scheduled,nominal=r.estimatedDeparture??r.scheduled;
  const ready=finite(r.estimatedReady)?r.estimatedReady+Math.max(0,start-nominal):null;
  if(!finite(start)||!finite(ready)||ready<=start||ready<=from)continue;
  const list=byTail.get(r.aircraftId)||[];list.push({r,start,ready});byTail.set(r.aircraftId,list);
 }
 for(const list of byTail.values()){
  list.sort((a,b)=>a.start-b.start||a.r.routeId-b.r.routeId);
  let previous=null;
  for(const x of list){
   if(previous&&x.r.scheduled>=from&&x.start<previous.ready){
    const route=routes.get(x.r.routeId);if(route){covered.delete(flightKey(x.r));emit(route,x.r.scheduled,"overlap","Estimated duty overlaps flight "+previous.r.number+" including turnaround.",x.r,pairs.outbound.get(flightKey(x.r))??pairs.returns.get(flightKey(x.r)));}
   }
   if(!previous||x.ready>previous.ready)previous=x;
  }
 }
 issues.sort((a,b)=>a.scheduled-b.scheduled||a.routeId-b.routeId||a.kind.localeCompare(b.kind));
 return {from,to,requested:events.length,covered:covered.size,issues,unknown:issues.filter(x=>x.kind==="unknown").length,projected:!source.active||!!source.projected,uncertain:!!source.uncertain||source.until<to||!!source.projectionIncomplete};
}
