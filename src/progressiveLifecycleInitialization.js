// Shared dated rotation and lifecycle initialization. No scripted movement events.
import {planProgressiveRotations} from "./progressiveRotation.js";
import {createLifecycle} from "./progressiveLifecycle.js";
export function initializeProgressiveLifecycle(scenario,from,to){
 const plan=planProgressiveRotations(scenario.profile,null,from,to,{fixedAssignments:scenario.assignments,allowProjectedDelay:scenario.pilotVersion!=null&&!scenario.assignments,strictHub:scenario.pilotVersion!=null&&!scenario.assignments});
 return createLifecycle(scenario.profile,plan,from);
}
export function initializeMappedLifecycle(scenario,occupied,from,to){
 const s=initializeProgressiveLifecycle(scenario,from,to);
 s.groundMode="mapped-outbound-preview";
 s.initialStands=Object.fromEntries(occupied.filter(o=>(scenario.mappedAirports??[scenario.profile.homebase]).some(a=>a.id===o.airportId)).map(o=>[o.aircraftId,o.stand]));
 return s;
}
