// Test adapter only: fixed movement milestones, no geometry, ATC or collision claims.
// Same fictional day assignments as the full-day airport lab. Independent of legacy map.
import {MIN} from "./dispatchConstants.js";
import {planProgressiveRotations} from "./progressiveRotation.js";
import {createLifecycle,advanceLifecycle,applyLifecycleEvent} from "./progressiveLifecycle.js";
export function initProgressiveDay(scenario,from,to){
 const plan=planProgressiveRotations(scenario.profile,null,from,to,{fixedAssignments:scenario.assignments,allowProjectedDelay:scenario.pilotVersion!=null&&!scenario.assignments,strictHub:scenario.pilotVersion!=null&&!scenario.assignments});
 return createLifecycle(scenario.profile,plan,from);
}
function nextMovement(s,t){
 const r=s.records[t.flightKey];if(!r)return null;
 let kind,at,extra={};
 switch(t.phase){
 case "Ready for departure":kind="OUT";at=Math.max(r.scheduled,t.readyAt);extra={mode:"pushback"};break;
 case "Pushback":kind="PUSHBACK_COMPLETE";at=t.phaseAt+3*MIN;break;
 case "Taxi-out":kind="HOLDING_POINT";at=t.phaseAt+7*MIN;break;
 case "Holding point":kind="LINE_UP";at=t.phaseAt+MIN;break;
 case "Line-up":kind="OFF";at=t.phaseAt+MIN;break;
 case "Airborne":kind="ON";at=Math.max(t.phaseAt+MIN,r.actual.OUT+(r.estimatedArrival-r.scheduled)-8*MIN);extra={airportId:r.destinationId};break;
 case "Landing":kind="RUNWAY_VACATED";at=t.phaseAt+MIN;break;
 case "Taxi-in":kind="IN";at=t.phaseAt+7*MIN;extra={airportId:r.destinationId};break;
 default:return null;
 }
 return {kind,at,tailId:t.id,flightKey:t.flightKey,...extra};
}
export function advanceProgressiveDay(state,target){
 let s=state;
 if(target<s.cursor)throw Error("Cannot rewind lifecycle fixture");
 // Interleave handling events and externally reported scripted milestones.
 // Every iteration consumes at least one event, with deterministic tie order.
 for(let guard=0;guard<100000;guard++){
  const m=s.tails.map(t=>nextMovement(s,t)).filter(Boolean).sort((a,b)=>a.at-b.at||a.tailId-b.tailId)[0];
  const q=s.queue[0];
  if(q&&q.at<=target&&(!m||q.at<=m.at)){s=advanceLifecycle(s,q.at);continue;}
  if(m&&m.at<=target){s=applyLifecycleEvent(s,m);continue;}
  return advanceLifecycle(s,target);
 }
 throw Error("Lifecycle fixture event limit");
}
export function progressiveDayReport(s){
 const phases={},rows=Object.values(s.records);
 for(const t of s.tails)phases[t.phase]=(phases[t.phase]||0)+1;
 return {at:s.cursor,phases,planned:rows.length,unassigned:rows.filter(r=>r.status==="unassigned").length,completed:rows.filter(r=>r.status==="complete").length,lateOut:rows.filter(r=>r.actual.OUT>r.scheduled).length,active:rows.filter(r=>r.status==="active").length,blocked:rows.filter(r=>r.status==="blocked").length};
}
