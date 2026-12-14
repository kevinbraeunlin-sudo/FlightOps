// Advisory planning, never creates a duty or changes an assignment.
import {departuresBetween} from "./scheduledFlights.js";
import {blockTimePrediction} from "./schedule.js";
import {turnaroundPrediction} from "./groundTiming.js";
const MIN=60000,DAY=86400000;
const label=r=>(r.origin?.iata||r.origin?.ident||"?")+"–"+(r.destination?.iata||r.destination?.ident||"?");
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const turn=(p,r,modelId)=>turnaroundPrediction(r.destination.id,[modelId],p.blockHistory||[],p.groundProfiles||[]).minutes*MIN;
const block=(p,r,modelId)=> (r.blockMinutes??blockTimePrediction(r.origin,r.destination,[modelId],p.blockHistory||[]).minutes)*MIN;
export function proposedDuties(profile,legs,modelId,range,now){
 return departuresBetween(legs.filter(r=>r?.enabled&&r.modelIds.includes(modelId)),Math.max(now,range.start)-1,range.end-1).flatMap(({r,scheduled})=>{
  const arrival=scheduled+block(profile,r,modelId),end=arrival+turn(profile,r,modelId);
  if(!Number.isFinite(end)||arrival<=scheduled||end<=range.start)return [];
  return [{id:"draft:"+r.id+":"+scheduled,start:scheduled,arrival,end,label:label(r),number:r.flightNumber,kind:"proposed"}];
 });
}
export function knownDuties(profile,aircraft,records,forecast,range,excludeIds=[]){
 const routes=new Map((profile.routes||[]).map(r=>[r.id,r])),byKey=new Map();
 for(const [kind,rows] of [["forecast",forecast||[]],["record",records||[]]])for(const r of rows){
  if(r.aircraftId!==aircraft.id||!Number.isFinite(r.scheduled)||["Cancelled","No aircraft","Ground issue","blocked"].includes(r.status))continue;
  const route=routes.get(r.routeId),from=r.origin??route?.origin,to=r.destination??route?.destination;
  if(!from||!to)continue;
  // Do not hide already started or completed duties when editing.
  if(excludeIds.includes(r.routeId)&&r.actual?.OUT==null&&r.status!=="En route"&&!(kind==="record"&&Number.isFinite(r.departure)&&r.departure<=range.now))continue;
  const start=r.departure??r.scheduled,arrival=r.arrival??r.scheduledArrival??(start+block(profile,{...route,origin:from,destination:to},aircraft.modelId));
  const end=arrival+turn(profile,{destination:to},aircraft.modelId);
  if(!Number.isFinite(start)||!Number.isFinite(end)||arrival<=start||end<=range.start||start>=range.end)continue;
  const actual=kind==="record"&&Number.isFinite(r.departure)&&Number.isFinite(r.arrival);
  byKey.set(r.routeId+":"+r.scheduled,{id:"known:"+r.routeId+":"+r.scheduled,start,arrival,end,label:label({origin:from,destination:to}),number:r.number??route?.flightNumber,kind:actual?"record":"forecast"});
 }
 return [...byKey.values()].sort((a,b)=>a.start-b.start);
}
export function planningConflicts(proposed,known){
 return proposed.map(a=>({...a,conflicts:[...known,...proposed.filter(b=>b.id!==a.id)].filter(b=>overlap(a,b)).map(b=>b.id)}));
}
export function planningWeek(now){
 const start=Math.floor(now/DAY)*DAY;return {start,end:start+7*DAY,now};
}
