// Shared production stand allocation and physical access checks.
import {allocateInitialStand} from "./gatePlanning.js";
import {liveGroundPath,liveShape,liveSweep,liveShapesConflict} from "./liveAircraftGround.js";
import {getAircraft} from "./aircraft.js";
import {bearing} from "./runwayPlanning.js";
// Initial allocations in the isolated POE world must be compatible with the
// actual live protection envelopes. A stationary fit alone is insufficient:
// leave space for the first mapped stand-access movement in both directions.
export function poeStandAccessShapes(stand,modelId,airport){
 const model=getAircraft(modelId);
 if(!stand?.position||!Number.isFinite(stand.heading)||!Number.isFinite(model?.lengthM)||!Number.isFinite(model?.wingspanM))return null;
 const pose={...stand.position,heading:stand.heading};
 const parked=liveShape(pose,modelId,airport);
 const margin=r=>({...r,halfLength:r.halfLength+.35,halfWidth:r.halfWidth+.35});
 if(!stand.accessPath?.length||stand.accessPath.length<2)return {parked,access:[margin(parked)]};
 try{
  // Direction follows the assigned parked heading, including drive-through.
  // A lead-in can curve; choose the movement orientation by the first
  // mapped segment, without altering the parked pose.
  const a=stand.accessPath[0],b=stand.accessPath[1];
  const course=bearing(a,b);
  // The path builder accepts a 20–25 kt nominal taxi setting; reverse
  // primitives independently cap actual pushback motion at 4 kt.
  const reverse=Math.abs((stand.heading-course+540)%360-180)>90;
  const path=liveGroundPath(stand.accessPath,modelId,22.5,reverse);
  return {parked,access:liveSweep(path,0,path.length,airport).map(margin)};
 }catch{return null;}
}
export function poeStandPairClear(a,b){
 return !!a&&!!b&&!liveShapesConflict(a.access,[b.parked])&&!liveShapesConflict(b.access,[a.parked]);
}
export function initialPoeStandOccupancy(profile,at,standsByAirport,selected=[],nativeEligible=null){
 const occupied=[],shapesByAirport=new Map();
 // Preserve explicitly selected delivery stands before allocating unlocated tails.
 for(const entry of selected){
  const a=profile.fleet.find(x=>x.id===entry.aircraftId),stand=entry.stand,airport=a?.location;
  const current=standsByAirport[entry.airportId]?.find(s=>s.id===stand?.id);
  const geometry=s=>JSON.stringify([s.position,s.nodeId,s.accessPath,s.arrivalNodeId,s.arrivalAccessPath]);
  if(!a||airport.id!==entry.airportId||a.acquiredAt>at||occupied.some(o=>o.aircraftId===a.id)||!current||geometry(current)!==geometry(stand)||nativeEligible&&!nativeEligible(entry.airportId,stand,a.modelId))throw Error("Selected delivery stand requires verified matching geometry");
  const shapes=poeStandAccessShapes(stand,a.modelId,airport),prior=shapesByAirport.get(airport.id)||[];
  if(!shapes||!prior.every(p=>poeStandPairClear(p,shapes)))throw Error("Selected delivery stands have conflicting access envelopes");
  occupied.push(entry);prior.push(shapes);shapesByAirport.set(airport.id,prior);
 }
 for(const aircraft of profile.fleet||[]){
  if(occupied.some(o=>o.aircraftId===aircraft.id))continue;
  const airport=aircraft.location,id=airport.id;
  const previous=shapesByAirport.get(id)||[];
  let pool=(standsByAirport[id]||[]).filter(s=>s.position&&s.parkingVersion===2&&s.accessPath?.length>=2);
  while(pool.length){
   const entry=allocateInitialStand(profile,aircraft,at,{[id]:pool},occupied,[],nativeEligible,{allowXpArrival:!!nativeEligible});
   if(!entry)break;
   const shapes=poeStandAccessShapes(entry.stand,aircraft.modelId,airport);
   if(shapes&&previous.every(p=>poeStandPairClear(p,shapes))){
    occupied.push(entry);previous.push(shapes);shapesByAirport.set(id,previous);break;
   }
   pool=pool.filter(s=>s.id!==entry.stand.id);
  }
 }
 return occupied;
}
