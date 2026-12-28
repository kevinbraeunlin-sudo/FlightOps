// Expire only an unmoved blocked dated departure, not an active flight.
import {flightKey} from "./dispatchConstants.js";
import {blockedDepartureExpired} from "./departurePlanRetry.js";
// Private checkpoint transition: preserve physical parking, completed OOOI,
// and dated market identities; release all unstarted duties on this tail.
// Future rows return to the existing rotation planner, never teleport a tail.
export function expireBlockedDepartureDuties(state,profile=null){
 if(state?.turnaroundMode!=="actual-on-block-v1")return state;
 let records=state.records,tails=state.tails;
 const at=state.cursor,parked=state.parkedStands??state.initialStands??{},routes=new Map((profile?.routes??[]).map(r=>[r.id,r]));
 for(const [i,t] of state.tails.entries()){
  const r=state.records[t.flightKey];
  if(!blockedDepartureExpired(t,r,parked[t.id],at,routes.get(r?.routeId))||t.airportId!==r.originId||state.groundTows?.[t.id]||t.arrivalServiceKey||state.queue.some(e=>e.tailId===t.id)||t.tasks.some(x=>x.status!=="complete"))continue;
  const suffix=t.duties.slice(t.nextIndex);
  if(!suffix.length||flightKey(suffix[0])!==t.flightKey)continue;
  const keys=suffix.map(flightKey);
  if(new Set(keys).size!==keys.length||keys.some(k=>{const x=state.records[k];return !x||x.aircraftId!==t.id||!x.actual||Object.values(x.actual).some(v=>v!=null)||x.settlement||x.departureStand||x.arrivalService||x.historicalRoute||x.ghost;}))continue;
  if(records===state.records){records={...records};tails=[...tails];}
  const incomingKey=r.turnaround?.previousFlightKey;
  if(incomingKey&&records[incomingKey]?.nextFlightKey===t.flightKey){const incoming={...records[incomingKey]};delete incoming.nextFlightKey;records[incomingKey]=incoming;}
  for(const [j,key] of keys.entries()){
   const x={...records[key]},cancel=j===0||x.scheduled<=at;
   const reason=j===0?"Blocked departure retry window expired":cancel?"Missed following rotation after blocked departure":"Aircraft released for replanning after blocked departure";
   for(const field of ["readyAt","turnaround","arrivalStand","groundPreview","flightPlan","deliveryDecision","activationWait","plannedPredecessorKey","estimatedDeparture","estimatedArrival","estimatedReady","nextFlightKey"])delete x[field];
   x.aircraftId=null;x.status=cancel?"cancelled":"unassigned";x.reason=reason;
   if(cancel){x.cancelledAt=at;x.cancelledAircraftId=t.id;}
   records[key]=x;
  }
  tails[i]={...t,duties:t.duties.slice(0,t.nextIndex),flightKey:null,readyAt:null,tasks:[],phase:"Parked",phaseAt:at};
 }
 return records===state.records?state:{...state,records,tails};
}
