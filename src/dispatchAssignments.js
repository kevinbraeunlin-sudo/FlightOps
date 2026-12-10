// Legacy short-horizon assignment projection; not an operational clearance.
import {flightKey} from "./dispatchConstants.js";
import {departuresBetween} from "./scheduledFlights.js";
export const assignmentSignature=p=>JSON.stringify(["stand-label-v2-early-turnaround-v1-following-v1-dynamics-v1-directional-v1-runway-v1-flow-v1-hold-v2-rotation-stand-v1-eddf-leadin-v4-drive-through-v1-fleet-coverage-v1",(p.routes||[]).map(r=>[r.id,r.configuredAt,r.enabled,r.origin.id,r.destination.id,r.departure,r.days,r.modelIds,r.flightNumber,r.blockMinutes,r.motionMode,r.returnOfId,r.predecessorId,r.rotationTurnaroundByModel]),(p.fleet||[]).map(a=>[a.id,a.modelId,a.acquiredAt]),p.groundProfiles||[]]);
function plannedForRoute(f,r){return !!r&&r.enabled&&r.flightNumber===f.number&&r.origin.id===f.origin.id&&r.destination.id===f.destination.id&&departuresBetween([r],f.scheduled-1,f.scheduled).length>0;}
export function savedAssignments(profile,now){
 const models=new Map((profile?.fleet||[]).map(a=>[a.id,a.modelId])),routes=new Map((profile?.routes||[]).map(r=>[r.id,r]));
 const committed=new Set((profile?.dispatch?.flights||[]).filter(f=>f.aircraftId!=null).map(flightKey));
 return (profile?.dispatch?.assignmentPlan?.rows||[]).filter(f=>f.scheduled>now&&f.departure>now&&!committed.has(flightKey(f))&&plannedForRoute(f,routes.get(f.routeId))&&routes.get(f.routeId).modelIds.includes(models.get(f.aircraftId)));
}
