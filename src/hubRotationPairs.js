// Explicit dated Hub-and-Spoke pairs. Independent and chain models retained for compatibility.
import {effectiveOperations} from "./operations.js";
import {datedHubReturn} from "./schedule.js";
import {departuresBetween} from "./scheduledFlights.js";
import {DAY,flightKey} from "./dispatchConstants.js";
export const isHubDuty=(profile,r)=>!!profile.homebase&&effectiveOperations(profile,r)==="hub";
export function hubRotationPairs(profile,from,to,{ignoreConfiguredAt=false}={}){
 const hub=profile.homebase?.id,backByOut=new Map(),outbound=new Map(),returns=new Map(),ambiguous=new Set();
 if(hub==null)return {outbound,returns};
 const routes=(profile.routes||[]).filter(r=>r.enabled&&isHubDuty(profile,r));
 for(const r of routes)if(r.returnOfId!=null&&r.destination.id===hub&&r.origin.id!==hub){
  const list=backByOut.get(r.returnOfId)||[];list.push(r);backByOut.set(r.returnOfId,list);
 }
 const outs=routes.filter(r=>r.origin.id===hub&&r.destination.id!==hub&&r.returnOfId==null&&backByOut.get(r.id)?.length===1);
 for(const {r,scheduled} of departuresBetween(outs,from-7*DAY-1,to-1)){
  if(!ignoreConfiguredAt&&r.configuredAt>scheduled)continue;
  const back=backByOut.get(r.id)[0],at=datedHubReturn(profile,r,ignoreConfiguredAt?{...back,configuredAt:undefined}:back,scheduled);
  if(at==null)continue;
  const outKey=flightKey({routeId:r.id,scheduled}),returnKey=flightKey({routeId:back.id,scheduled:at});
  const pair={outKey,returnKey,outbound:r,returnRoute:back,outScheduled:scheduled,returnScheduled:at};
  if(returns.has(returnKey)){ambiguous.add(returnKey);continue;}
  outbound.set(outKey,pair);returns.set(returnKey,pair);
 }
 for(const key of ambiguous){const pair=returns.get(key);if(pair)outbound.delete(pair.outKey);returns.delete(key);}
 return {outbound,returns};
}

// A timetable can contain a return on its first day although its previous
// outbound was never published. Identify only a provable startup gap;
// do not treat an unassigned but valid linked flight as non-operating.
export function startupReturnGap(r,pair,hypothetical,startedAt,records){
 if(!r||r.aircraftId!=null||r.actual?.OUT!=null||r.historicalRoute||pair||!hypothetical||r.hubOutboundKey||r.hubReturnKey||records.has(hypothetical.outKey))return false;
 return Number.isFinite(startedAt)&&hypothetical.outScheduled<startedAt||Number.isFinite(hypothetical.outbound.configuredAt)&&hypothetical.outScheduled<hypothetical.outbound.configuredAt;
}
