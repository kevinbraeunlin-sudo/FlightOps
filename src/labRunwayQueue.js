// Experimental lab-only checkpoint queue repair. Never change a completed movement.
// Limited to mapped hub departures whose destination has no mapped arrival,
// latest flight per tail, immutable off-block time and no observed takeoff.
import {departureHoldTimeline,departureHoldAt} from "./groundHoldDiagnostics.js";
import {buildGroundPlan,withRunwayHold} from "./groundMovement.js";
import {holdEntries,appendHold} from "./groundHolds.js";
import {createRunwayPlanner,flightRunwayWindows,findRunwayHoldPoint,physicalRunway} from "./runwayReservations.js";
import {createFootprintPlanner} from "./footprintReservations.js";
import {flowWindowAllowed} from "./runwayFlowPlan.js";
const key=f=>f.routeId+":"+f.scheduled;
const base=g=>buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,g.runwayHold??null);
function replaceWait(g,point,wait){
 let hold=null;const original=holdEntries(g.runwayHold);
 for(const h of original){const same=h.kind==="runway"&&h.partIndex===point.partIndex&&h.fraction===point.fraction;hold=appendHold(hold,h.partIndex,h.fraction,same?wait:h.waitMs,h.kind,g.runwayHold.plannedMs);}
 const candidate={...g,runwayHold:hold};return {...candidate,durationMs:base(candidate).durationMs};
}
function timeline(plan){
 const rows=[];for(const [part,offset] of [[plan.reverse,0],[plan.forward,plan.reverse?.durationMs||0]])if(part)for(const s of part.segments)rows.push({...s,absoluteStart:offset+s.start*1000,absoluteEnd:offset+s.end*1000});return rows;
}
// Strict structural prefix proof. The active stationary segment may change
// its future end, but geometry, its start and all preceding segments must match.
export function sameMotionPrefix(old,newer,elapsed){
 if(elapsed<=0)return true;
 const a=timeline(base(old)),b=timeline(base(newer));
 const prefix=rows=>rows.filter(s=>s.absoluteStart<elapsed).map(s=>{
  const active=s.absoluteEnd>elapsed,stationary=s.v0===0&&s.v1===0&&!s.pivot;
  return {p:s.p,from:s.from,to:s.to,v0:s.v0,v1:s.v1,start:s.absoluteStart,end:active&&stationary?elapsed:s.absoluteEnd,phase:s.phase,pivot:s.pivot};
 });
 return JSON.stringify(prefix(a))===JSON.stringify(prefix(b));
}
export function readyRunwayQueue(flights,at){
 return flights.flatMap(f=>{const h=departureHoldAt(f,at);return h?.kind==="runway"?[{f,h}]:[];}).sort((a,b)=>a.h.start-b.h.start||a.f.departure-b.f.departure||a.f.routeId-b.f.routeId);
}
export function adjustLabRunwayQueue(d,environment){
 if(!environment?.footprintReservations)return d;
 const at=d.cursor,id=environment.munichLab.airportId,data=environment.ground[id],runway=createRunwayPlanner(environment.ground),afc=createFootprintPlanner(environment.ground);
 const latest=new Map(d.tails.map(t=>[t.id,t]));
 const eligible=f=>f.aircraftId!=null&&f.origin.id===id&&f.destination.id!==id&&!f.groundArrival&&f.groundDeparture?.version===4&&!f.groundDeparture.trafficControl&&!f.taxiOutObservation&&key(latest.get(f.aircraftId)?.last||{})===key(f)&&!latest.get(f.aircraftId)?.service&&f.departure+f.groundDeparture.durationMs>at;
 const candidates=d.flights.filter(eligible);
 function moved(f,g){return {...f,groundDeparture:g,arrival:f.arrival+g.durationMs-f.groundDeparture.durationMs};}
 function valid(changed,all){
  for(const f of changed){
   const old=d.flights.find(x=>key(x)===key(f));
   if(!old||f.departure!==old.departure||f.departure+f.groundDeparture.durationMs<=at||!sameMotionPrefix(old.groundDeparture,f.groundDeparture,at-f.departure))return false;
   const others=all.filter(x=>key(x)!==key(f));
   if(runway.check(f,others)||afc.check(f.groundDeparture,f.departure,id,f.aircraftId,others))return false;
   for(const w of flightRunwayWindows(f,environment.ground)){
    const flow=(d.flowPlans||[]).find(p=>p.airportId===w.airportId);
    if(flow&&w.kind!=="Crossing"&&!flowWindowAllowed(flow,f.runwayPlan[["Takeoff","Line-up"].includes(w.kind)?"departure":"arrival"]?.operatingFlow,w.start,w.end))return false;
   }
  }return true;
 }
 function apply(changed){
  const map=new Map(changed.map(f=>[key(f),f])),flights=d.flights.map(f=>map.get(key(f))||f);
  if(!valid(changed,flights))return null;
  const tails=d.tails.map(t=>{const f=t.last&&map.get(key(t.last));return f?{...t,last:f,readyAt:t.readyAt+f.arrival-t.last.arrival}:t;});
  const gateState=d.gateState&&{...d.gateState,reservations:d.gateState.reservations.map(r=>{const f=map.get(key(r));return f?{...r,eta:f.arrival}:r;})};
  return {...d,flights,tails,...(gateState?{gateState}:{})};
 }
 // Earliest actual runway hold arrival wins, not off-block time. Only one
 // accepted edit per minute checkpoint. Retain all other committed slots.
 const queue=readyRunwayQueue(candidates,at);
 for(const {f,h} of queue){
  if(h.remainingMs<2000||h.end-at<2000)continue;
  const wait=Math.max(1000,Math.ceil(at-h.start)+1000);
  if(wait>=h.waitMs)continue;
  try{
   const first=moved(f,replaceWait(f.groundDeparture,h,wait));
   const alone=apply([first]);if(alone)return alone;
   // If a later aircraft owns the slot, try one bounded swap. Never delay
   // someone already at the holding point earlier than this aircraft.
   const peers=candidates.filter(b=>key(b)!==key(f)&&physicalRunway(b.runwayPlan.departure.ident)===physicalRunway(f.runwayPlan.departure.ident)&&!queue.some(q=>key(q.f)===key(b)&&q.h.start<=h.start))
    .sort((a,b)=>a.departure+a.groundDeparture.durationMs-b.departure-b.groundDeparture.durationMs||a.routeId-b.routeId);
   for(const b of peers.slice(0,8)){
    if(!runway.check(first,[b]))continue;
    const existing=departureHoldTimeline(b).find(x=>x.kind==="runway"&&x.end>at);
    const point=existing||findRunwayHoldPoint(b.groundDeparture,b.runwayPlan.departure,data);if(!point)continue;
    const after=flightRunwayWindows(first,environment.ground).filter(w=>w.airportId===id).reduce((n,w)=>Math.max(n,w.end),at);
    const extra=Math.max(1000,Math.ceil(after-(b.departure+b.groundDeparture.durationMs))+60000);
    for(const delta of [extra,extra+30000,extra+60000]){
     let g;try{g=existing?replaceWait(b.groundDeparture,existing,Math.round(existing.waitMs)+delta):withRunwayHold(b.groundDeparture,point.partIndex,point.fraction,delta,"runway");}catch{continue;}
     const swapped=apply([first,moved(b,g)]);if(swapped)return swapped;
    }
   }
  }catch{/* No safe revision: keep old validated plan. */}
  break; // do not let a later waiting aircraft jump an earlier one
 }
 return d;
}
