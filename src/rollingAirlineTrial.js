// Extend an isolated POE trial at fixed simulated boundaries, never by
// creating another world or resetting the clock. Planning is predictive;
// actual movement and ground readiness remain authoritative.
import {appendLifecyclePlan} from "./progressiveLifecycle.js";
import {planProgressiveRotations} from "./progressiveRotation.js";
import {MIN,DAY,flightKey} from "./dispatchConstants.js";
export const ROLLING_LEAD_MS=12*60*MIN,MAX_TRIAL_RECORDS=10000;
const turnMinutes=t=>Math.max(0,...t.profile.tasks.map(x=>x.start+x.duration));
export function projectedTrialTails(state){
 return state.tails.flatMap(t=>{
  const current=state.records[t.flightKey];
  if(t.phase==="Ground movement"||t.phase==="Rotation blocked"||current?.groundPreview?.stage==="Blocked")return [];
  const pending=t.duties.slice(t.nextIndex),last=pending.at(-1);
  if(last){
   const r=state.records[flightKey(last)];
   if(!r||!Number.isFinite(r.estimatedReady))return [];
   // Carry known delay forward; an overdue active leg is still occupied.
   const late=current?Math.max(0,(current.actual.OUT??state.cursor)-current.scheduled):0;
   const occupied=current?.actual.OUT!=null&&current.actual.IN==null?state.cursor+turnMinutes(t)*MIN:state.cursor;
   return [{id:t.id,airportId:last.destinationId,readyAt:Math.max(r.estimatedReady+late,occupied),previousRoute:last.routeId}];
  }
  if(t.airportId==null)return [];
  const previous=t.nextIndex>0?state.records[flightKey(t.duties[t.nextIndex-1])]:null;
  return [{id:t.id,airportId:t.airportId,readyAt:Math.max(state.cursor,previous?.actual.IN!=null?t.onBlockAt+turnMinutes(t)*MIN:state.cursor),previousRoute:previous?.routeId??null}];
 });
}
export function extendTrialHorizon(trial){
 const {scenario,lifecycle}=trial,from=scenario.to,to=from+DAY;
 if(lifecycle.cursor>from||!Number.isSafeInteger(to)||to>Date.UTC(2100,0,2))throw Error("Trial horizon exceeds supported dates");
 const mapped=new Set(scenario.mappedAirports.map(a=>a.id));
 const missing=scenario.profile.routes.filter(r=>r.enabled).flatMap(r=>[r.origin,r.destination]).find(a=>!mapped.has(a.id));
 if(missing)throw Error("Earlier trial lacks mapped airport "+(missing.icao||missing.ident)+"; restart with all timetable airports downloaded");
 const plan=planProgressiveRotations(scenario.profile,null,from,to,{projectedTails:projectedTrialTails(lifecycle)});
 if(Object.keys(lifecycle.records).length+plan.rows.length>MAX_TRIAL_RECORDS)throw Error("Trial record limit reached; keep this backup or start a new trial");
 return {...trial,scenario:{...scenario,to},lifecycle:appendLifecyclePlan(lifecycle,plan)};
}
