// Presentation only. Do not recalculate bookings, change reservations or
// imply a tail is assigned simply because its timetable is linked.
import {DAY,flightKey} from "./dispatchConstants.js";
import {hubRotationPairs} from "./hubRotationPairs.js";
export const flightHasIssue=r=>["No aircraft","Ground issue","Rotation blocked"].includes(r.status);
export const flightIsActive=r=>r.actual.IN==null&&(r.actual.OUT!=null||r.aircraftId!=null&&!["Planned","Parked","No aircraft","Arrived"].includes(r.status));
export function flightPassengerSummary(r,at){
 const d=r.demand,p=r.passengers;
 const demand=d?(d.day<=Math.floor(at/DAY)*DAY?d.scenarioRequests:d.expectedRequests):null;
 const seats=d?.seats??null,booked=p?.booked??null,boarded=p?.boarded??null,transported=p?.transported??null;
 const count=transported??boarded??booked;
 return {demand,seats,booked,boarded,transported,count,label:transported!=null?"Transported":boarded!=null?"On board":"Booked",requested:p?.requested??null,denied:p?.denied??null,free:seats!=null&&booked!=null?Math.max(0,seats-booked):null,load:seats>0&&count!=null?Math.round(count/seats*100):null};
}
export function boardRotationIndex(profile,flights,from,to){
 const byKey=new Map(flights.map(r=>[flightKey(r),r])),pairs=hubRotationPairs(profile,from,to);
 return {byKey,pairs};
}
export function boardRotation(r,index){
 const key=flightKey(r),pair=index.pairs.outbound.get(key)??index.pairs.returns.get(key);
 const outKey=r.hubOutboundKey??(!r.historicalRoute?pair?.outKey:null),returnKey=r.hubReturnKey??(!r.historicalRoute?pair?.returnKey:null);
 if(!outKey||!returnKey)return null;
 const isReturn=key===returnKey,otherKey=isReturn?outKey:returnKey,other=index.byKey.get(otherKey);
 const number=other?.number??(isReturn?pair?.outbound.flightNumber:pair?.returnRoute.flightNumber);
 const same=r.aircraftId!=null&&other?.aircraftId===r.aircraftId;
 return {isReturn,number:number??null,scheduled:other?.scheduled??(isReturn?pair?.outScheduled:pair?.returnScheduled)??null,registration:other?.registration??null,same,status:!other?"Not yet planned":r.aircraftId==null||other.aircraftId==null?"Aircraft missing":same?"Same aircraft":"Different aircraft",arrived:other?.actual.IN!=null,actualIn:other?.actual.IN??null,estimatedArrival:other?.estimatedArrival??null};
}
