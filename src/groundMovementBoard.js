import {getAircraft} from "./aircraft.js";
import {getGroundVehicle} from "./groundVehicles.js";
import {tugPoolAt,findAvailableTug} from "./tugDispatcher.js";
import {standCapacitySuitable} from "./gatePlanning.js";
import {aircraftStandAllowed} from "./airportPreferences.js";
import {adjacentStandConflict} from "./standConflicts.js";
import {activeGroundTows,towAvailable,towReservations} from "./poeGroundTow.js";
export function groundMovementBoard(runtime){
 if(!runtime)return {active:[],history:[],available:[],airports:[],tugs:[],at:null};
 const {scenario,lifecycle:s}=runtime,p=scenario.profile,fleet=new Map(p.fleet.map(a=>[a.id,a])),airports=scenario.mappedAirports;
 const label=id=>fleet.get(id)?.registration??String(id);
 const airport=id=>airports.find(a=>a.id===id);
 const active=activeGroundTows(s).map(j=>{
  const paths=j.plan.paths,totalM=paths.reduce((sum,p)=>sum+p.length,0),movedM=Math.min(totalM,paths.slice(0,j.leg).reduce((sum,p)=>sum+p.length,0)+j.s);
  const tug=j.tugId?s.groundTugs?.[j.tugId]:null;
  return {tugId:j.tugId??null,tugName:tug?getGroundVehicle(tug.vehicleId)?.name:null,aircraftId:j.aircraftId,airportId:j.airportId,airport:airport(j.airportId),registration:label(j.aircraftId),modelId:fleet.get(j.aircraftId)?.modelId,from:j.plan.source.label,to:j.plan.target.label,stage:j.stage,totalM,movedM,progress:totalM>0?Math.max(0,Math.min(100,100*movedM/totalM)):0,speedKt:j.pose.groundSpeedKt,elapsedMs:Math.max(0,s.cursor-j.requestedAt),remainingServiceMs:j.until==null?null:Math.max(0,j.until-s.cursor),blocker:j.blocker==null?null:label(j.blocker),requestedAt:j.requestedAt};
 }).sort((a,b)=>a.requestedAt-b.requestedAt||a.aircraftId-b.aircraftId);
 const history=(s.groundTowHistory??[]).map(j=>({...j,airport:airport(j.airportId),registration:label(j.aircraftId),elapsedMs:j.completedAt-j.requestedAt})).sort((a,b)=>b.completedAt-a.completedAt||a.aircraftId-b.aircraftId);
 const available=s.tails.filter(t=>towAvailable(s,t)).map(t=>({id:t.id,airportId:t.airportId,airport:airport(t.airportId),registration:label(t.id),modelId:t.modelId,tugAvailable:!!findAvailableTug(s,t.airportId,t.modelId),stand:(s.parkedStands??s.initialStands)[t.id]})).sort((a,b)=>a.registration.localeCompare(b.registration));
 const tugs=airports.flatMap(a=>tugPoolAt(s,a.id).map(t=>({...t,airport:a,name:getGroundVehicle(t.vehicleId)?.name,classLabel:getGroundVehicle(t.vehicleId)?.classLabel,registration:t.assignedAircraftId==null?null:label(t.assignedAircraftId),stage:t.assignedAircraftId==null?null:s.groundTows?.[t.assignedAircraftId]?.stage,legacyBusy:active.some(j=>j.airportId===a.id&&!j.tugId)})));
 return {active,history,available,airports,tugs,at:s.cursor};
}
export function groundTowCandidates(runtime,aircraftId,stands){
 if(!runtime)return [];
 const {scenario,lifecycle:s}=runtime,p=scenario.profile,t=s.tails.find(x=>x.id===aircraftId);
 if(!towAvailable(s,t))return [];
 const source=(s.parkedStands??s.initialStands)[t.id],model=getAircraft(t.modelId);
 if(source?.parkingVersion!==2||!source.accessPath?.length||!Number.isFinite(model?.lengthM)||!Number.isFinite(model?.wingspanM))return [];
 const occupied=s.tails.flatMap(a=>{const stand=(s.parkedStands??s.initialStands)[a.id];return stand&&a.airportId!=null?[{aircraftId:a.id,airportId:a.airportId,stand}]:[];});
 const reservations=[...towReservations(s),...Object.values(s.records).filter(r=>r.arrivalStand?.status==="Reserved"&&r.actual.IN==null).map(r=>({aircraftId:r.aircraftId,airportId:r.destinationId,stand:r.arrivalStand.stand}))];
 const entries=[...occupied,...reservations],modelFor=o=>getAircraft(p.fleet.find(a=>a.id===o.aircraftId)?.modelId);
 return (stands?.[t.airportId]??[]).filter(a=>a.id!==source.id&&a.position&&a.parkingVersion===2&&a.accessPath?.length&&aircraftStandAllowed(p,t.airportId,t.modelId,a.id)&&standCapacitySuitable(a,model,false)&&!adjacentStandConflict(a,model,entries,t.airportId,modelFor,o=>o.aircraftId===t.id&&o.stand.id===source.id)).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})||a.id.localeCompare(b.id));
}
