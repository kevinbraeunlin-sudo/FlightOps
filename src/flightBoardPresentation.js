// Presentation only. Do not recalculate bookings, change reservations or
// imply a tail is assigned simply because its timetable is linked.
import {DAY,flightKey} from "./dispatchConstants.js";
import {hubRotationPairs,startupReturnGap} from "./hubRotationPairs.js";
export const flightHasIssue=(r,startupGap=false)=>startupGap!==true&&["No aircraft","Ground issue","Rotation blocked"].includes(r.status);
export const flightIsActive=r=>r.actual.IN==null&&(r.actual.OUT!=null||r.aircraftId!=null&&!["Planned","Parked","No aircraft","Arrived"].includes(r.status));
export function flightPassengerSummary(r,at){
 const d=r.demand,p=r.passengers;
 const demand=d?(d.day<=Math.floor(at/DAY)*DAY?d.scenarioRequests:d.expectedRequests):null;
 const seats=d?.seats??null,booked=p?.booked??null,boarded=p?.boarded??null,transported=p?.transported??null;
 const count=transported??boarded??booked;
 return {demand,seats,booked,boarded,transported,count,label:transported!=null?"Transported":boarded!=null?"On board":"Booked",requested:p?.requested??null,denied:p?.denied??null,free:seats!=null&&booked!=null?Math.max(0,seats-booked):null,load:seats>0&&count!=null?Math.round(count/seats*100):null};
}
export function boardRotationIndex(profile,flights,from,to,{plannedUntil=null,startedAt=null}={}){
 const byKey=new Map(flights.map(r=>[flightKey(r),r])),pairs=hubRotationPairs(profile,from,to);
 const startupPairs=hubRotationPairs(profile,from,to,{ignoreConfiguredAt:true});
 return {byKey,pairs,startupPairs,plannedUntil,startedAt,routes:new Map((profile.routes||[]).map(r=>[r.id,r]))};
}
export function boardRotation(r,index){
 const key=flightKey(r),pair=index.pairs.outbound.get(key)??index.pairs.returns.get(key);
 const outKey=r.hubOutboundKey??(!r.historicalRoute?pair?.outKey:null),returnKey=r.hubReturnKey??(!r.historicalRoute?pair?.returnKey:null);
 if(!outKey||!returnKey)return null;
 const isReturn=key===returnKey,otherKey=isReturn?outKey:returnKey,other=index.byKey.get(otherKey);
 const number=other?.number??(isReturn?pair?.outbound.flightNumber:pair?.returnRoute.flightNumber)??index.routes?.get(Number(otherKey.split(":")[0]))?.flightNumber;
 const same=r.aircraftId!=null&&other?.aircraftId===r.aircraftId;
 const keyTime=Number(otherKey.split(":").at(-1)),scheduled=other?.scheduled??(isReturn?pair?.outScheduled:pair?.returnScheduled)??(Number.isSafeInteger(keyTime)?keyTime:null);
 const status=!other?(scheduled!=null&&index.startedAt!=null&&scheduled<index.startedAt?"Before operations started":scheduled!=null&&index.plannedUntil!=null&&scheduled>=index.plannedUntil?"Outside planning horizon":"Not yet planned"):r.aircraftId==null||other.aircraftId==null?"Aircraft missing":same?"Same aircraft":"Different aircraft";
 return {isReturn,number:number??null,scheduled,registration:other?.registration??null,same,status,arrived:other?.actual.IN!=null,actualIn:other?.actual.IN??null,estimatedArrival:other?.estimatedArrival??null};
}

// Display full calendar dates in UTC and the airport's IANA time zone.
export function datedFlightTime(at,zone="UTC"){
 if(!Number.isFinite(at))return "—";
 try{return new Intl.DateTimeFormat("en-GB",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(at);}catch{return "—";}
}

export function boardStartupReturn(r,index){const key=flightKey(r);return startupReturnGap(r,index.pairs.returns.get(key),index.startupPairs?.returns.get(key),index.startedAt,index.byKey);}
export function boardMissingInbound(r,index){return r.aircraftId==null&&!r.historicalRoute&&index.routes?.get(r.routeId)?.returnOfId!=null&&!r.hubOutboundKey&&!index.pairs.returns.has(flightKey(r));}
