import {xpArrivalStandAdmitted} from "./xplanePoeArrival.js";
import {towReservations} from "./poeGroundTow.js";
import {forecastStandRelease,forecastMovingStandRelease,standReleaseArrivalETA} from "./progressiveStandRelease.js";
// POE-06 Early Gate Assignment. One canonical reservation per dated flight.
// Stand management owns allocation; Center/Approach request it, Ground consumes it.
import {getAircraft} from "./aircraft.js";
import {selectStand,validateStand,standTypeCompatibility} from "./gatePlanning.js";
import {standRoutingSource} from "./standLeadIn.js";
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
import {routeArrivalGateRestricted} from "./airportPreferences.js";
import {operatingStandIds} from "./airportOperatingProfiles.js";
import {distance} from "./runwayPlanning.js";
import {liveShape,liveShapesConflict,liveStoppingShapes,liveRunwayIntrusion} from "./liveAircraftGround.js";
export const ARRIVAL_STAND_RETRY_MS=60000;
export const ARRIVAL_RESERVATION_LEAD_MS=20*60000;
export const ARRIVAL_RESERVATION_PLANNING_BUFFER_MS=5*60000;
// Request early, not only after TOD. The direct remaining-distance estimate
// intentionally excludes terminal maneuver time so the request is not delayed
// by an optimistic scheduled block time. This is a forecast, not an actual
// landing time or physical stand release.
export function arrivalReservationDue(record,at,pose,center){
 if(!Number.isFinite(at)||!record||record.actual?.ON!=null||record.actual?.IN!=null)return false;
 const horizon=ARRIVAL_RESERVATION_LEAD_MS+ARRIVAL_RESERVATION_PLANNING_BUFFER_MS;
 const nm=center?.remainingNm,gs=pose?.groundSpeedKt;
 const flightMs=Number.isFinite(nm)&&nm>=0&&Number.isFinite(gs)&&gs>0?nm/gs*3600000:Infinity;
 const scheduleMs=Number.isFinite(record.estimatedArrival)?record.estimatedArrival-at:Infinity;
 return Math.min(flightMs,scheduleMs)<=horizon;
}
const metres=(a,b)=>distance(a,b)*1852,point=n=>({lat:n.lat,lng:n.lon});
const copy=x=>JSON.parse(JSON.stringify(x));
export function arrivalStandClaims(state,tail,airportId){
 const parked=state.parkedStands??state.initialStands??{};
 const occupied=[],reservations=towReservations(state,airportId,tail.id);
 for(const t of state.tails){
  if(t.id===tail.id)continue;
  const r=state.records[t.flightKey],stand=parked[t.id],a=r?.arrivalStand;
  if(t.airportId===airportId&&stand&&r?.actual.OUT==null)occupied.push({aircraftId:t.id,airportId,stand});
  const reserved=a?.status==="Reserved"&&a.airportId===airportId&&r.actual.IN==null?a.stand:t.airportId===airportId&&t.phase==="Taxi-in"?r?.groundPreview?.taxiIn?.stand:null;
  if(reserved)reservations.push({aircraftId:t.id,airportId,stand:reserved,routeId:r.routeId,scheduled:r.scheduled});
 }
 return {occupied,reservations};
}
export function arrivalStandPool(ctx,state,tail,record,at,barriers,vehicles=[],runway=null,futureETA=null){
 const origin=ctx.profile.homebase,airportId=record.destinationId,model=getAircraft(tail.modelId);
 if(airportId!==origin.id||!ctx.data?.graph?.nodes||!ctx.profile.fleet?.some(t=>t.id===tail.id)||!model)return null;
 const catalog=ctx.environmentAt(at).stands?.[airportId]||[],claims=arrivalStandClaims(state,tail,airportId);
 const releaseForecasts=new Map(),otherShapes=vehicles.filter(v=>v.id!==tail.id).map(v=>({id:v.id,shapes:liveStoppingShapes(v,origin)}));
 const remaining=catalog.filter(s=>{
  if(ctx.data.source==="x-plane-apt.dat"&&!xpArrivalStandAdmitted(ctx,s,tail.modelId)||s.xpArrivalOnly&&ctx.data.source!=="x-plane-apt.dat")return false;
  if(s.parkingVersion!==2||!s.position||!s.accessPath?.length||!standTypeCompatibility(ctx.profile,airportId,tail.modelId,s).ok)return false;
  try{
   const pose={...s.position,heading:s.heading},shape=[liveShape(pose,tail.modelId,origin)];
   if(liveRunwayIntrusion(pose,tail.modelId,origin,barriers).length)return false;
   const occupied=claims.occupied.filter(o=>o.stand.id===s.id);
   // Only the exact occupying tail may be conditionally ignored, never
   // adjacent stands, competing reservations or other physical obstacles.
   if(Number.isFinite(futureETA)&&occupied.length===1){
    const forecast=forecastStandRelease(ctx,state,occupied[0],tail,s,at,futureETA,barriers,vehicles);
    if(forecast&&!otherShapes.some(v=>v.id!==forecast.aircraftId&&liveShapesConflict(shape,v.shapes))){releaseForecasts.set(s.id,forecast);return true;}
   }
   // A previous conditional reservation may survive OUT only through
   // the exact owner's current verified movement. Never create a new
   // conditional claim from an unassociated taxiing aircraft.
   const old=record.arrivalStand,prior=old?.status==="Reserved"&&old.stand?.id===s.id&&old.airportId===airportId&&old.tailId===tail.id&&old.flightKey===tail.flightKey?old.releaseForecast:null;
   if(prior){
    const owner=state.tails.find(t=>t.id===prior.aircraftId),r=state.records[owner?.flightKey];
    if(owner?.airportId===airportId&&owner.flightKey===prior.flightKey&&r?.actual?.OUT!=null&&r.actual.OFF==null){
     // Missing actual owner geometry is not evidence of physical vacancy.
     const current=otherShapes.find(v=>v.id===owner.id);
     if(!current)return false;
     if(liveShapesConflict(shape,current.shapes)){
      if(Number.isFinite(futureETA)&&!otherShapes.some(v=>v.id!==owner.id&&liveShapesConflict(shape,v.shapes))){
       const forecast=forecastMovingStandRelease(ctx,state,prior,tail,s,at,futureETA,barriers,vehicles);
       if(forecast){releaseForecasts.set(s.id,forecast);return true;}
      }
      return false;
     }
    }
   }
   return !otherShapes.some(v=>liveShapesConflict(shape,v.shapes));
  }catch{return false;}
 });
 const preferred=operatingStandIds(ctx.profile,airportId,"arrival",runway,tail.modelId);
 const select=(pool,occupied)=>selectStand(ctx.profile,airportId,tail.id,at,pool,occupied,claims.reservations,[],tail.flightKey,at,record.routeId,preferred,tail.flightKey+":arrival");
 const pick=pool=>{
  // Only rank candidates which passed the actual capacity/footprint filter.
  pool=remaining.filter(s=>pool.some(p=>p.id===s.id));
  const free=select(pool.filter(s=>!releaseForecasts.has(s.id)),claims.occupied);
  if(free)return free;
  const future=pool.filter(s=>{
   const f=releaseForecasts.get(s.id);
   return f&&select([s],claims.occupied.filter(o=>!(o.aircraftId===f.aircraftId&&o.stand.id===s.id)));
  });
  return select(future,[]);
 };
 return {remaining,pick,releaseForecasts};
}
// Before touchdown check that at least one directed mapped connection can
// reach the verified stand lead-in. This is access plausibility, not a
// promised exit/braking plan or a clearance. Actual taxi-in revalidates.
export function plausibleArrivalAccess(data,stand,modelId,runway=null){
 const source=standRoutingSource(data,stand,"arrival"),access=stand.driveThrough?stand.arrivalAccessPath:stand.accessPath,anchor=stand.driveThrough?stand.arrivalNodeId:stand.nodeId;
 if(!access?.length||!data.graph.nodes[anchor]||metres(point(data.graph.nodes[anchor]),access.at(-1))>.2)return false;
 const blockedEdges=new Set(data.graph.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from+":"+e.to,e.to+":"+e.from]));
 const features=data.features.filter(f=>f.kind==="runway"&&!f.area&&(!runway?.ident||String(f.ref||"").toUpperCase().split(/[\s/;,]+/).includes(runway.ident)));
 for(const f of features)for(const node of runwayConnections(data,f.id)){
  try{
   const path=computeTaxiRoute(source,{direction:"arrival",modelId,runwayId:f.id,runwayEnd:runway?.ident,runwayNodeId:node,standId:stand.id,routeMode:"network",wayIds:[],speedKt:22.5,blockedEdges});
   if(path.nodes.at(-1)===anchor&&path.nodes.length>=2)return true;
  }catch{}
 }
 return false;
}
function estimateAt(record,at,pose,center){
 // UI estimate only. No speculative release of occupied stands.
 const nm=center?.remainingNm,gs=pose?.groundSpeedKt;
 if(Number.isFinite(nm)&&Number.isFinite(gs)&&gs>0)return at+Math.round(Math.max(0,nm)/gs*3600000)+10*60000;
 return Number.isFinite(record.estimatedArrival)?Math.max(at,record.estimatedArrival):null;
}
export function reserveArrivalStand(ctx,state,tail,record,at,barriers,vehicles=[],trigger="Descent",runway=null,planProbe=null){
 const old=record.arrivalStand;
 if(old?.status==="Occupied"||record.actual.IN!=null)return old??null;
 if(old?.status==="Reserved"&&!planProbe)return old; // legacy/fixture without integrated forecast
 if(old?.retryAt>at)return old;
 const airportId=record.destinationId,g=record.groundPreview;
 const base={version:1,airportId,tailId:tail.id,flightKey:tail.flightKey,requestedAt:old?.requestedAt??at,trigger:old?.trigger??trigger,estimatedArrival:estimateAt(record,at,g?.pose,g?.center),revision:(old?.revision??0)+1,history:old?.history??[]};
 const futureETA=planProbe&&record.actual.ON==null?standReleaseArrivalETA(record,at,ctx.profile.homebase):null;
 const pool=arrivalStandPool(ctx,state,tail,record,at,barriers,vehicles,runway,futureETA);
 if(pool){
  let remaining=pool.remaining;
  for(let n=0;remaining.length&&n<32;n++){
   const stand=(old?.status==="Reserved"&&pool.pick(remaining.filter(s=>s.id===old.stand?.id)))||pool.pick(remaining);if(!stand)break;
   remaining=remaining.filter(s=>s.id!==stand.id);
   try{
    const candidate=validateStand(stand,{allowXpArrival:xpArrivalStandAdmitted(ctx,stand,tail.modelId)});
    const arrivalPlan=planProbe?planProbe(candidate):null;
    if(planProbe?!arrivalPlan:!plausibleArrivalAccess(ctx.data,candidate,tail.modelId,runway))continue;
    const same=old?.status==="Reserved"&&old.stand?.id===candidate.id;
    const history=old?.status==="Reserved"&&!same?[...base.history,{standId:old.stand.id,assignedAt:old.assignedAt,releasedAt:at,reason:"Arrival plan revalidated to different stand"}].slice(-20):base.history;
    const releaseForecast=pool.releaseForecasts.get(candidate.id);
    return {...base,history,status:"Reserved",stand:candidate,assignedAt:same?old.assignedAt:at,reason:releaseForecast?"Conditional reservation: verified expected stand release":arrivalPlan?"Verified forecast runway, exit and taxi-in":"Compatible mapped arrival stand",...(arrivalPlan?{arrivalPlan}:{}),...(releaseForecast?{releaseForecast}:{})};
   }catch{}
  }
 }
 if(old?.status==="Reserved")base.history=[...base.history,{standId:old.stand.id,assignedAt:old.assignedAt,releasedAt:at,reason:"Arrival plan no longer verified"}].slice(-20);
 return {...base,status:"Pending",stand:null,reason:planProbe&&pool?"No compatible available stand with verified runway exit and taxi-in":pool?(routeArrivalGateRestricted(ctx.profile,airportId,record.routeId)?"No selected arrival gate is compatible, available and reachable":"No compatible available stand with mapped arrival access"):"Destination ground package unavailable",retryAt:at+ARRIVAL_STAND_RETRY_MS};
}
export function groundArrivalReservation(record,tail,stand,at){
 const old=record.arrivalStand;
 if(old?.status==="Reserved"&&old.stand?.id===stand.id){const {releaseForecast,...confirmed}=old;return {...confirmed,stand:copy(stand),...(releaseForecast?{reason:"Conditional stand reservation confirmed by actual clearance"}:{})};}
 const history=[...(old?.history??[]),...(old?.status==="Reserved"?[{standId:old.stand.id,assignedAt:old.assignedAt,releasedAt:at,reason:"Reserved stand no longer reachable or available"}]:[])].slice(-20);
 return {version:1,airportId:record.destinationId,tailId:tail.id,flightKey:tail.flightKey,requestedAt:old?.requestedAt??at,trigger:old?.trigger??"Ground fallback",estimatedArrival:old?.estimatedArrival??null,revision:(old?.revision??0)+1,status:"Reserved",stand:copy(stand),assignedAt:at,history,reason:old?.status==="Reserved"?"Reassigned after actual exit validation":"Assigned at actual runway release"};
}
export function releaseInvalidArrivalStand(record,at){
 const old=record.arrivalStand;if(old?.status!=="Reserved")return;
 const {releaseForecast,arrivalPlan,...prior}=old;
 record.arrivalStand={...prior,status:"Pending",stand:null,reason:"Reserved stand no longer reachable or available from actual exit",retryAt:at+30000,revision:old.revision+1,history:[...(old.history??[]),{standId:old.stand.id,assignedAt:old.assignedAt,releasedAt:at,reason:"Actual taxi-in validation failed"}].slice(-20)};
}
