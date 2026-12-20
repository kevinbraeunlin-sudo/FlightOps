// Explicit developer-only synthetic traffic boundaries. Never touches airline save.
import {getAircraft} from "./aircraft.js";
import {getGroundProfile,validateGroundProfile} from "./groundTiming.js";
import {allocateInitialStand,standCapacitySuitable} from "./gatePlanning.js";
import {arrivalStandClaims} from "./progressiveArrivalStand.js";
import {liveShape,liveShapesConflict,liveRunwayIntrusion,runwayBarriers,liveStoppingShapes} from "./liveAircraftGround.js";
import {airportRunwayCandidates,bearing,distance,offset} from "./runwayPlanning.js";
import {performanceProfile,PERFORMANCE_VERSION,casToTas} from "./flightPerformance.js";
import {landingPlan,landingOwners} from "./progressiveLanding.js";
import {liveGroundPreviewPath} from "./liveGroundPreviewPath.js";
import {towVehicle} from "./poeGroundTow.js";
import {departureTugWaiting} from "./departureTugService.js";
import {flightKey} from "./dispatchConstants.js";
import {finalTrafficGap,ghostHandoffWait} from "./progressiveApproachControl.js";
export const GHOST_BOUNDARY_NM=10,GHOST_ARRIVAL_BOUNDARY_NM=12,GHOST_LIMIT=200;
const copy=x=>JSON.parse(JSON.stringify(x));
export function queueGhostWave(state,command){
 const {direction,carrier,modelId,count,intervalSeconds,airportId=null}=command,model=getAircraft(modelId);
 if(!["arrival","departure"].includes(direction)||!/^[A-Z]{3}$/.test(carrier)||!model||!performanceProfile(modelId)||!Number.isInteger(count)||count<1||count>20||!Number.isInteger(intervalSeconds)||intervalSeconds<30||intervalSeconds>600)throw Error("Invalid developer traffic wave");
 const s=copy(state);s.ghostQueue??=[];s.ghostLog??=[];
 const serial=s.ghostSerial??1000000,queued=s.ghostQueue.length;
 if(serial-1000000+queued+count>GHOST_LIMIT)throw Error("Developer ghost limit reached");
 let next=s.ghostCommandSerial??0;
 for(let i=0;i<count;i++)s.ghostQueue.push({id:++next,direction,carrier,modelId,airportId,at:s.cursor+i*intervalSeconds*1000,requestedAt:s.cursor,attempts:0});
 s.ghostCommandSerial=next;s.ghostQueue.sort((a,b)=>a.at-b.at||a.id-b.id);
 s.ghostLog.push({type:"wave",at:s.cursor,direction,carrier,modelId,airportId,count,intervalSeconds});
 return s;
}
// A new parked ghost must not materialize inside an already committed
// stopping envelope or verified runway exit. Actual poses alone are
// insufficient when another aircraft is moving toward that stand.
export function ghostGroundProtection(s,home){
 return [...s.tails.flatMap(t=>{
  if(t.airportId!==home.id)return [];
  const tow=towVehicle(s,t);if(tow)return liveStoppingShapes(tow,home);
  const g=s.records[t.flightKey]?.groundPreview,pose=g?.pose,m=g?.motion;
  if(!pose||pose.airborne)return [];
  if(m&&!m.complete&&!departureTugWaiting(g)&&(!g.landing||g.taxiIn||m.kind==="exit ground")){
   const path=liveGroundPreviewPath(t,g);
   return liveStoppingShapes({id:t.id,modelId:t.modelId,pose,path,s:m.s,v:m.v,end:m.end},home);
  }
  return [liveShape(pose,t.modelId,home)];
 }),...landingOwners(s,home.id,home).flatMap(o=>o.shapes??[])];
}
export function spawnGhost(state,scenario,environment,request){
 const s=state,at=s.cursor,home=(scenario.mappedAirports??[scenario.profile.homebase]).find(a=>a.id===(request.airportId??scenario.profile.homebase.id)),profile=scenario.profile,model=getAircraft(request.modelId);
 if(!home||!environment.ground[home.id])return "Airport not mapped in developer session";
 const ground=environment.ground[home.id],barriers=runwayBarriers(ground,home);
 const remote=profile.routes.flatMap(r=>[r.origin,r.destination]).find(a=>a.id!==home.id&&Number.isFinite(a.lat)&&Number.isFinite(a.lng));
 if(!remote||!model||!Number.isFinite(home.elevationFt))return "No verified airport/aircraft data";
 const id=(s.ghostSerial??1000000)+1,arrival=request.direction==="arrival",route={id,origin:arrival?remote:home,destination:arrival?home:remote,flightNumber:String(id-1000000+9000),departure:"00:00",days:[0],timeBasis:"utc",modelIds:[request.modelId],blockMinutes:90,enabled:true,motionMode:"performance",configuredAt:at};
 const aircraft={id,modelId:request.modelId,location:arrival?remote:home,acquiredAt:at,registration:"GHOST-"+(id-1000000),options:{},testFunded:true};
 const row={routeId:id,number:route.flightNumber,scheduled:at,originId:route.origin.id,destinationId:route.destination.id,aircraftId:id,status:arrival?"active":"ready",estimatedArrival:at+90*60000,actual:{},ghost:{direction:request.direction,spawnAt:at,commandId:request.id,boundaryNm:arrival?GHOST_ARRIVAL_BOUNDARY_NM:GHOST_BOUNDARY_NM,airportId:home.id}};
 const key=flightKey(row),tail={id,modelId:request.modelId,airportId:arrival?null:home.id,onBlockAt:at,phase:arrival?"Airborne":"Ready for departure",phaseAt:at,flightKey:key,readyAt:arrival?null:at,nextIndex:0,tasks:[],profile:validateGroundProfile(getGroundProfile(profile,request.modelId)),duties:[{...row}]};
 const expanded={...profile,fleet:[...profile.fleet,aircraft],routes:[...profile.routes,route]};
 let stand=null;
 if(arrival){
  const candidates=airportRunwayCandidates(home,bearing(remote,home),"arrival",environment,expanded,request.modelId);
  let selected=null;
  for(const rw of candidates){
   const runway={ident:rw.ident,threshold:{lat:rw.threshold.lat,lng:rw.threshold.lng},opposite:{lat:rw.opposite.lat,lng:rw.opposite.lng},heading:rw.heading,lengthFt:rw.lengthFt,operatingFlow:rw.operatingFlow??null};
   const altitudeFt=home.elevationFt+318*GHOST_ARRIVAL_BOUNDARY_NM;
   const pose={...offset(runway.threshold,runway.heading+180,GHOST_ARRIVAL_BOUNDARY_NM),heading:runway.heading,altitudeFt,aglFt:altitudeFt-home.elevationFt,groundSpeedKt:casToTas(180,altitudeFt),iasKt:180,airborne:true};
   if(!landingPlan({performanceVersion:PERFORMANCE_VERSION,runway,fieldFt:home.elevationFt,destinationId:home.id},request.modelId,home,barriers,environment.runwayConditions?.[home.id]??null))continue;
   if(finalTrafficGap(s,home.id,runway,pose,request.modelId,null,true)||ghostHandoffWait(s,home.id,runway,pose,request.modelId,at))continue;
   if(s.tails.some(t=>{const p=s.records[t.flightKey]?.groundPreview?.pose;return p?.airborne&&distance(p,pose)<4&&Math.abs(p.altitudeFt-altitudeFt)<1000;}))continue;
   selected={runway,pose};break;
  }
  if(!selected)return "Final injection waiting: runway, wake spacing or handoff slot";
  const {runway,pose}=selected;
  // actualOff is a synthetic integration boundary, NOT an actual OUT/OFF milestone.
  // Approach consumes the same controller state as a real flight.
  const approach={version:1,performanceVersion:PERFORMANCE_VERSION,stage:"Final",points:null,startedAt:at,lastAt:at,initialPose:{...pose},flightKey:key,routeId:id,modelId:request.modelId,actualOff:at,destinationId:home.id,destination:{lat:home.lat,lng:home.lng},upstreamConflict:false,runway,fieldFt:home.elevationFt,runwaySelectedAt:at,legStartedAt:at,verticalRateFpm:0,alongNm:GHOST_ARRIVAL_BOUNDARY_NM,crossNm:0};
  row.ghost.runway=runway.ident;
  row.groundPreview={live:true,stage:"Approach final",pose,center:{stage:"Complete",completedAt:at,initialPose:{...pose},waypointProgress:null,remainingNm:distance(pose,home),cruiseFt:pose.altitudeFt,elevationKnown:true,syntheticBoundary:true},approach};
 }else{
  const {occupied,reservations}=arrivalStandClaims(s,tail,home.id);
  const moving=ghostGroundProtection(s,home);
  let pool=(environment.stands[home.id]||[]).filter(q=>q.position&&q.parkingVersion===2&&standCapacitySuitable(q,model,false));
  while(pool.length){
   const entry=allocateInitialStand(expanded,aircraft,at,{[home.id]:pool},occupied,reservations);
   if(!entry)break;
   pool=pool.filter(x=>x.id!==entry.stand.id);
   const p={...entry.stand.position,heading:entry.stand.heading};
   if(liveRunwayIntrusion(p,request.modelId,home,barriers).length||liveShapesConflict([liveShape(p,request.modelId,home)],moving))continue;
   stand=entry.stand;break;
  }
  if(!stand)return "Departure injection waiting: no compatible free mapped stand";
 }
 s.ghostSerial=id;scenario.profile=expanded;scenario.carriers[id]=request.carrier;scenario.assignments[id]=id;
 s.records[key]=row;s.tails.push(tail);
 if(stand){s.initialStands[id]=stand;s.parkedStands??=copy(s.initialStands);s.parkedStands[id]=stand;}
 s.ghostLog??=[];s.ghostLog.push({type:"spawn",at,id,airportId:home.id,commandId:request.id,direction:request.direction,carrier:request.carrier,modelId:request.modelId,runway:row.ghost.runway??null,stand:stand?.label??null});
 return null;
}
export function processGhostQueue(state,scenario,environment){
 const s=state;s.ghostQueue??=[];const due=s.ghostQueue.filter(q=>q.at<=s.cursor);s.ghostQueue=s.ghostQueue.filter(q=>q.at>s.cursor);
 for(const q of due){
  const reason=spawnGhost(s,scenario,environment,q);
  if(reason){q.at=s.cursor+30000;q.attempts++;q.reason=reason;if(q.attempts<20)s.ghostQueue.push(q);else s.ghostLog.push({type:"spawn rejected",at:s.cursor,commandId:q.id,reason});}
 }
 s.ghostQueue.sort((a,b)=>a.at-b.at||a.id-b.id);return s;
}
export function retireGhostDepartures(s){
 for(const t of [...s.tails]){
  const r=s.records[t.flightKey],g=r?.groundPreview,z=g?.tower;
  if(r?.ghost?.direction!=="departure"||t.phase!=="Airborne"||z?.stage!=="Handoff"||!g.pose?.airborne||!z.plan.runwayEndPoint||distance(z.plan.runwayEndPoint,g.pose)<GHOST_BOUNDARY_NM)continue;
  s.ghostArchive??=[];s.ghostArchive.push({...r,retiredAt:s.cursor,retirement:"10 NM departure boundary",lastPose:{...g.pose}});
  s.ghostLog??=[];s.ghostLog.push({type:"despawn",id:t.id,at:s.cursor,direction:"departure",boundaryNm:GHOST_BOUNDARY_NM});
  s.tails=s.tails.filter(x=>x.id!==t.id);delete s.records[t.flightKey];delete s.initialStands[t.id];if(s.parkedStands)delete s.parkedStands[t.id];
 }
 return s;
}
