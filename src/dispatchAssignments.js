// Legacy short-horizon assignment projection; not an operational clearance.
import {flightKey} from "./dispatchConstants.js";
import {departuresBetween} from "./scheduledFlights.js";
// Operational inputs only. Fare/livery edits cannot invalidate a valid tail
// assignment, but changes to time basis, service or stand policy can.
export const assignmentSignature=p=>JSON.stringify(["assignment-v2",(p.routes||[]).map(r=>[r.id,r.configuredAt,r.enabled,r.origin.id,r.destination.id,r.origin.zone,r.destination.zone,r.departure,r.days,r.modelIds,r.flightNumber,r.blockMinutes,r.motionMode,r.returnOfId,r.predecessorId,r.timeBasis,r.rotationTurnaroundMinutes,r.operationsMode,r.departureStandIds,r.arrivalStandIds,r.departureGateProfile,r.arrivalGateProfile,r.arrivalGateRestricted]),(p.fleet||[]).map(a=>[a.id,a.modelId,a.acquiredAt]),p.groundProfiles||[],p.airportPreferences||[],p.operationsMode??null]);
export const MAX_ASSIGNMENT_SIGNATURE=500000;
function plannedForRoute(f,r){return !!r&&r.enabled&&r.flightNumber===f.number&&r.origin.id===f.origin.id&&r.destination.id===f.destination.id&&departuresBetween([r],f.scheduled-1,f.scheduled).length>0;}
export function savedAssignments(profile,now,signature=null){
 const d=profile?.dispatch,plan=d?.assignmentPlan;
 if(!plan||Object.keys(d.groundTows??{}).length||plan.signature!==(signature??assignmentSignature(profile)))return [];
 const models=new Map((profile?.fleet||[]).map(a=>[a.id,a.modelId])),routes=new Map((profile?.routes||[]).map(r=>[r.id,r]));
 const committed=new Set((profile?.dispatch?.flights||[]).filter(f=>f.aircraftId!=null).map(flightKey));
 const tails=new Map((d.tails||[]).map(t=>[t.id,t]));
 return plan.rows.filter(f=>f.scheduled>now&&f.departure>now&&!committed.has(flightKey(f))&&plannedForRoute(f,routes.get(f.routeId))&&routes.get(f.routeId).modelIds.includes(models.get(f.aircraftId))&&!(tails.get(f.aircraftId)?.readyAt>f.departure));
}
