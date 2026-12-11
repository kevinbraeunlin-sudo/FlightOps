// POE tow-service inventory, independent of imported pictures.
// One provisional airport service slot per class. An idle slot has no mapped
// physical position until a verified GSE parking/access network is available.
import {GROUND_VEHICLES,getGroundVehicle,gameTugForAircraft} from "./groundVehicles.js";
import {getAircraft} from "./aircraft.js";
export const TUG_POOL_VERSION=1;
export const tugId=(airportId,vehicleId)=>"GSE:"+airportId+":"+vehicleId;
const validAirport=id=>Number.isSafeInteger(id)&&id>0;
const availableSlot=(airportId,v)=>({id:tugId(airportId,v.id),airportId,vehicleId:v.id,assignedAircraftId:null,assignedAt:null,lastCompletedAt:null});
export function tugPoolAt(s,airportId){
 if(!validAirport(airportId))return [];
 return GROUND_VEHICLES.map(v=>s.groundTugs?.[tugId(airportId,v.id)]??availableSlot(airportId,v));
}
export function findAvailableTug(s,airportId,modelId){
 // Older saved in-progress jobs used an unlimited schematic service. Do not
 // introduce a competing allocation at that airport until they finish.
 if(Object.values(s.groundTows??{}).some(j=>j.airportId===airportId&&j.tugId==null))return null;
 const v=gameTugForAircraft(getAircraft(modelId));
 if(!v)return null;
 return tugPoolAt(s,airportId).find(t=>t.vehicleId===v.id&&t.assignedAircraftId==null)??null;
}
// Mutation only inside the cloned authoritative tow transaction.
export function assignTug(s,airportId,aircraftId,modelId,at){
 const t=findAvailableTug(s,airportId,modelId);
 if(!t)throw Error("No available tug of the required game class at this airport. Wait for the active tow to finish.");
 if(Object.values(s.groundTugs??{}).some(v=>v.assignedAircraftId===aircraftId))throw Error("Aircraft already has a tug");
 s.groundTugPoolVersion=TUG_POOL_VERSION;s.groundTugs??={};
 for(const v of tugPoolAt(s,airportId))s.groundTugs[v.id]={...v};
 s.groundTugs[t.id]={...t,assignedAircraftId:aircraftId,assignedAt:at};
 return s.groundTugs[t.id];
}
export function releaseTug(s,j,at){
 if(j.tugId==null)return; // pre-v51 job finishes using its unchanged lifecycle
 const t=s.groundTugs?.[j.tugId];
 if(!t||t.assignedAircraftId!==j.aircraftId||t.airportId!==j.airportId)throw Error("Tug assignment mismatch");
 s.groundTugs[t.id]={...t,assignedAircraftId:null,assignedAt:null,lastCompletedAt:at};
}
export function validateTugPool(s){
 if(s.groundTugs==null&&s.groundTugPoolVersion==null){
  if(Object.values(s.groundTows??{}).some(j=>j.tugId!=null))throw Error("Missing tug pool");
  return s;
 }
 if(s.groundTugPoolVersion!==TUG_POOL_VERSION||!s.groundTugs||typeof s.groundTugs!=="object"||Array.isArray(s.groundTugs))throw Error("Invalid tug pool");
 const assigned=new Set(),airports=new Set(),validTime=t=>Number.isSafeInteger(t)&&t>=0&&t<=s.cursor;
 for(const [id,t] of Object.entries(s.groundTugs)){
  if(!t||id!==t.id||!validAirport(t.airportId)||!getGroundVehicle(t.vehicleId)||id!==tugId(t.airportId,t.vehicleId)||t.lastCompletedAt!==null&&!validTime(t.lastCompletedAt))throw Error("Invalid saved tug");
  airports.add(t.airportId);
  if(t.assignedAircraftId===null){if(t.assignedAt!==null)throw Error("Invalid idle tug");continue;}
  const j=s.groundTows?.[t.assignedAircraftId],tail=s.tails.find(x=>x.id===t.assignedAircraftId);
  if(assigned.has(t.assignedAircraftId)||!j||!tail||j.tugId!==id||j.airportId!==t.airportId||j.requestedAt!==t.assignedAt||!validTime(t.assignedAt)||gameTugForAircraft(getAircraft(tail.modelId))?.id!==t.vehicleId)throw Error("Invalid saved tug assignment");
  assigned.add(t.assignedAircraftId);
 }
 for(const airportId of airports)if(GROUND_VEHICLES.some(v=>!Object.hasOwn(s.groundTugs,tugId(airportId,v.id))))throw Error("Incomplete saved tug pool");
 for(const j of Object.values(s.groundTows??{}))if(j.tugId!=null&&!assigned.has(j.aircraftId))throw Error("Tow missing assigned tug");
 return s;
}
