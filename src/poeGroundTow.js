// POE authoritative towing lifecycle. No separate ground simulation.
// Keep both stands claimed until the stationary uncoupling completes.
import {towDestinationConflict} from "./legacyTowTraffic.js";
import {prepareGroundTow,revalidateTowPlan,TOW_VERSION,TOW_MAX_KT,configuredTowCapacity} from "./groundTow.js";
import {livePose,liveRunwayIntrusion,runwayBarriers} from "./liveAircraftGround.js";
import {validateStand} from "./gatePlanning.js";
import {distance} from "./runwayPlanning.js";
import {assignTug,releaseTug,validateTugPool} from "./tugDispatcher.js";
const copy=x=>JSON.parse(JSON.stringify(x)),KT=.514444,EPS=1e-6;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const TUG_COUPLING_MS=60000,TUG_UNCOUPLING_MS=60000;
export const activeGroundTows=s=>Object.values(s.groundTows??{});
export const towAvailable=(s,t)=>t?.phase==="Parked"&&t.airportId!=null&&!t.flightKey&&!t.arrivalServiceKey&&!t.tasks?.some(x=>x.status!=="complete")&&!t.duties?.slice(t.nextIndex).length&&!s.groundTows?.[t.id]&&!!(s.parkedStands??s.initialStands)?.[t.id]?.position;
export function towReservations(s,airportId=null,exclude=null){
 return activeGroundTows(s).filter(j=>j.aircraftId!==exclude&&(airportId==null||j.airportId===airportId)).map(j=>({aircraftId:j.aircraftId,airportId:j.airportId,stand:j.plan.target,tow:true}));
}
export function requestPoeGroundTow(runtime,environment,action){
 const {scenario,lifecycle:old}=runtime,t=old.tails.find(x=>x.id===action.aircraftId);
 if(action.confirmed!==true||!towAvailable(old,t)||t.airportId!==action.airportId)throw Error("Select an available parked aircraft without an assigned duty");
 const origin=scenario.mappedAirports.find(a=>a.id===t.airportId),data=environment?.ground?.[t.airportId],stands=environment?.stands?.[t.airportId]??[];
 if(!origin||!data)throw Error("Mapped airport infrastructure required");
 const occupied=old.tails.flatMap(t=>{const stand=(old.parkedStands??old.initialStands)[t.id];return stand&&t.airportId!=null?[{aircraftId:t.id,airportId:t.airportId,stand}]:[];});
 const reservations=[...towReservations(old),...Object.values(old.records).filter(r=>r.arrivalStand?.status==="Reserved"&&r.actual.IN==null).map(r=>({aircraftId:r.aircraftId,airportId:r.destinationId,stand:r.arrivalStand.stand}))];
 const source=occupied.find(x=>x.aircraftId===t.id);
 const target=stands.find(x=>x.id===action.standId);
 if(!source?.stand?.accessPath?.length||source.stand.parkingVersion!==2)throw Error("Source stand "+(source?.stand?.label??"unknown")+" lacks a verified mapped lead-in");
 if(target?.parkingVersion!==2||!target.accessPath?.length)throw Error("Destination stand "+(target?.label??action.standId)+" lacks a verified mapped lead-in");
 // Canonical geometry, independently revalidated against the same airport pack
 // when the simulation resumes. Never trust a client-supplied route.
 source.stand=validateStand(source.stand);
 const dest=validateStand(target);
 const preview=prepareGroundTow({data,airportId:t.airportId,profile:scenario.profile,aircraftId:t.id,targetStandId:dest.id,stands:[dest],gateState:{occupied,reservations},origin,checkRoute:plan=>{const hit=towDestinationConflict(plan,old.groundTows,origin,t.id);return hit?"Concurrent tow conflict with "+(scenario.profile.fleet.find(a=>a.id===hit.aircraftId)?.registration??hit.aircraftId)+": "+hit.reason:null;}});
 if(preview.status!=="Planned")throw Error(preview.reason);
 const s=copy(old),tail=s.tails.find(x=>x.id===t.id),at=s.cursor;
 s.parkedStands??=copy(s.initialStands);
 const plan=preview.plan,pose=livePose(plan.paths[0],0),tug=assignTug(s,t.airportId,t.id,t.modelId,at);
 s.groundTows??={};
 s.groundTows[t.id]={version:TOW_VERSION,aircraftId:t.id,airportId:t.airportId,tugId:tug.id,plan,leg:0,s:0,v:0,pose,stage:"Coupling tug",requestedAt:at,until:at+TUG_COUPLING_MS,blocker:null};
 tail.phase="Ground movement";tail.phaseAt=at;
 return {...runtime,lifecycle:s};
}
export function towVehicle(s,t){
 const j=s.groundTows?.[t.id];if(!j)return null;
 const path=j.plan.paths[j.leg],moving=j.stage!=="Coupling tug"&&j.stage!=="Disconnecting tug";
 return {id:t.id,modelId:t.modelId,pose:j.pose,towAttached:true,priority:j.requestedAt,...(moving?{path,s:j.s,v:j.v,end:path.length,crossingYields:j.crossingYields??[]}:{})};
}
// A single call per airport per simulation second before movement proposals.
export function updateTowService(s,airportId,at){
 for(const j of activeGroundTows(s)){
  if(j.airportId!==airportId||j.until==null||at<j.until)continue;
  const t=s.tails.find(x=>x.id===j.aircraftId);
  if(j.stage==="Coupling tug"){j.stage=j.plan.paths[0].reverse?"Pushback":"Under tow";delete j.until;continue;}
  if(j.stage!=="Disconnecting tug")throw Error("Invalid tow service");
  s.parkedStands[t.id]={...j.plan.target,position:{lat:j.pose.lat,lng:j.pose.lng},heading:j.pose.heading};
  // Historical arrival claims must not retain an occupied source after transfer.
  for(const r of Object.values(s.records))if(r.aircraftId===t.id&&r.arrivalStand?.status==="Occupied"&&r.arrivalStand.stand?.id===j.plan.source.id)r.arrivalStand={...r.arrivalStand,status:"Released",releasedAt:at};
  t.phase="Parked";t.phaseAt=at;t.onBlockAt=at;
  releaseTug(s,j,at);
  s.groundTowHistory??=[];s.groundTowHistory.push({aircraftId:t.id,airportId:j.airportId,...(j.tugId?{tugId:j.tugId}:{}),from:j.plan.source.label,to:j.plan.target.label,requestedAt:j.requestedAt,completedAt:at});
  s.groundTowHistory=s.groundTowHistory.slice(-50);delete s.groundTows[t.id];
 }
}
export function applyTowGroundChoice(s,x,origin,barriers,end){
 const j=s.groundTows?.[x.id];if(!j)return false;
 if(!x.path)return true;
 const path=j.plan.paths[j.leg];
 if(x.path!==path||x.s<j.s-EPS||x.s>path.length+EPS||x.v<0||x.v>TOW_MAX_KT*KT+EPS||liveRunwayIntrusion(x.pose,path.modelId,origin,barriers,true).length)throw Error("Invalid tow ground result");
 j.s=x.s;j.v=x.v;j.pose=x.pose;j.blocker=x.blocker??null;j.crossingYields=x.complete?[]:x.crossingYields??[];
 if(!x.complete){j.stage=x.blocker!=null&&x.v<.01?"Holding":path.reverse?"Pushback":"Under tow";return true;}
 if(x.v>EPS||Math.abs(x.s-path.length)>EPS)throw Error("Tow leg has not stopped");
 if(j.leg+1<j.plan.paths.length){j.leg++;j.s=0;j.v=0;j.pose=livePose(j.plan.paths[j.leg],0);j.stage="Under tow";j.blocker=null;}
 else {j.stage="Disconnecting tug";j.until=end+TUG_UNCOUPLING_MS;j.blocker=null;}
 return true;
}
export function validateTowLifecycle(s){
 const rows=activeGroundTows(s),phase="Ground movement";
 if(s.groundTows!=null&&(typeof s.groundTows!=="object"||Array.isArray(s.groundTows))||rows.length>s.tails.length||s.tails.some(t=>(t.phase===phase)!==!!s.groundTows?.[t.id]))throw Error("Invalid ground movement state");
 for(const [key,j] of Object.entries(s.groundTows??{})){
  const t=s.tails.find(t=>t.id===j.aircraftId),p=j.plan,path=p?.paths?.[j.leg],service=["Coupling tug","Disconnecting tug"].includes(j.stage);
  if(String(j.aircraftId)!==key||!t||t.airportId!==j.airportId||t.flightKey||t.arrivalServiceKey||t.duties.slice(t.nextIndex).length||t.tasks.some(x=>x.status!=="complete")||j.version!==TOW_VERSION||p?.version!==TOW_VERSION||p.modelId!==t.modelId||!Array.isArray(p.paths)||p.paths.length<1||p.paths.length>2||!Number.isInteger(j.leg)||!path||!Array.isArray(path.parts)||!path.parts.length||path.parts.length>40000||!Number.isFinite(path.length)||path.length<=0||!Number.isFinite(j.s)||j.s<0||j.s>path.length+EPS||!Number.isFinite(j.v)||j.v<0||j.v>(path.reverse?4:TOW_MAX_KT)*KT+EPS||!["Coupling tug","Pushback","Under tow","Holding","Disconnecting tug"].includes(j.stage)||!Number.isSafeInteger(j.requestedAt)||j.requestedAt>s.cursor||service&&(!Number.isSafeInteger(j.until)||j.until<s.cursor||j.v!==0)||!service&&j.until!=null)throw Error("Invalid saved tow");
  validateStand(p.source);validateStand(p.target);
  const source=(s.parkedStands??s.initialStands)?.[t.id];
  if(source?.id!==p.source.id||p.source.id===p.target.id||!source.position||distance(source.position,p.source.position)*1852>.1||!Number.isFinite(j.pose?.lat)||!Number.isFinite(j.pose?.lng)||!Number.isFinite(j.pose?.heading)||!Number.isFinite(j.pose?.groundSpeedKt))throw Error("Invalid saved tow pose");
 }
 if(s.groundTowHistory!=null&&(!Array.isArray(s.groundTowHistory)||s.groundTowHistory.length>50||s.groundTowHistory.some(h=>!Number.isSafeInteger(h.completedAt)||h.completedAt>s.cursor||h.completedAt<h.requestedAt)))throw Error("Invalid tow history");
 return validateTugPool(s);
}
export function revalidateTowRoutes(s,scopes){
 validateTowLifecycle(s);
 for(const j of activeGroundTows(s)){
  const scope=scopes.find(q=>q.origin.id===j.airportId);
  if(!scope)throw Error("Missing tow airport");
  const p=revalidateTowPlan(scope.ctx.data,j.plan,scope.origin,configuredTowCapacity(scope.ctx.profile,j.airportId,j.plan.modelId,j.plan.target.id));
  if(!p||!same(livePose(p.paths[j.leg],j.s,j.v),j.pose))throw Error("Saved tow route no longer matches mapped geometry");
  j.plan=p;
 }
}
