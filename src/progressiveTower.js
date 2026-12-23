// POE-05 first outbound Tower slice. Provisional game calibration only.
// Separate line-up and takeoff reservations; same-direction line-ups may coexist only behind the protected leading corridor.
import {physicalRunway} from "./runwayIdentity.js";
import {lineUpBehindExit} from "./progressiveRunwayExit.js";
import {bearing,distance,offset,airportRunwayCandidates} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
import {PERFORMANCE_VERSION,versionedPerformanceSource} from "./flightPerformance.js";
import {crossingOwners} from "./progressiveRunwayCrossing.js";
import {departureIntersectionKeys,intersectionOwnerConflict,departureIntersectionOwners} from "./towerIntersectionProtection.js";
import {livePose,liveShape,liveSweep,liveStoppingShapes,liveShapesConflict} from "./liveAircraftGround.js";
const KT=.514444,EPS=1e-6,turn=(a,b)=>Math.abs((a-b+540)%360-180);
const field=a=>Number.isFinite(a.elevationFt)?a.elevationFt:0;
const metres=(a,b)=>distance(a,b)*1852;
export function towerTakeoffProfile(modelId,performanceVersion=PERFORMANCE_VERSION){
 const model=getAircraft(modelId);if(!model||!Number.isFinite(model.lengthM)||!Number.isFinite(model.wingspanM))return null;
 const heavy=model.wingspanM>=70,wide=model.wingspanM>=45;
 const source=versionedPerformanceSource(modelId,performanceVersion)??model;
 const calibrated=source.profileStatus==="provisional-game-calibration";
 const targetKt=calibrated?source.rotationKt:heavy?165:wide?155:145,seconds=calibrated?source.takeoffSeconds:heavy?48:wide?42:35;
 return {targetKt,seconds,acceleration:targetKt*KT/seconds,rollM:targetKt*KT*seconds/2,climbFpm:calibrated?source.climbFpm:heavy?1400:wide?1700:2200};
}
export function towerQueue(requests){
 return [...requests].sort((a,b)=>a.holdingAt-b.holdingAt||a.scheduled-b.scheduled||a.id-b.id);
}
// Verify the actual line-up endpoint is on the selected runway axis, and
// the entire roll is inside identified mapped runway protection. Reject
// incomplete data or opposite/closed direction. Mapped intersections during
// forward roll/climb are coordinated by physical runway ownership.
export function towerPlan(ctx,route,t,g,path,barriers,at){
 const origin=ctx.profile.homebase,ident=g.taxi?.runwayEnd,key=physicalRunway(ident);
 if(!key||g.motion?.kind!=="holding point"||!g.motion.complete||g.motion.v>EPS||path.reverse)return null;
 const runway=airportRunwayCandidates(route.origin,bearing(route.origin,route.destination),"departure",ctx.environmentAt(at),ctx.profile,t.modelId).find(r=>r.ident===ident);
 const perf=towerTakeoffProfile(t.modelId),own=barriers.filter(b=>b.key===key),others=barriers.filter(b=>b.key!==key);
 if(!runway||!perf||!own.length)return null;
 const start=livePose(path,path.length),heading=runway.heading,remaining=metres(start,runway.opposite),model=getAircraft(t.modelId);
 if(turn(start.heading,heading)>2||turn(bearing(start,runway.opposite),heading)>2||
    Math.abs(metres(runway.threshold,start)+remaining-metres(runway.threshold,runway.opposite))>1||
    remaining<perf.rollM+model.lengthM/2+15)return null;
 const line=liveSweep(path,g.motion.s,path.length,origin);
 if(!liveShapesConflict(line,own.map(b=>b.shape))||liveShapesConflict(line,others.map(b=>b.shape)))return null;
 // Actual mapped runway must cover the roll centerline, not just its start.
 const rotation=offset(start,heading,perf.rollM/1852);
 for(let m=0;m<=perf.rollM+EPS;m+=10){
  const pose={...offset(start,heading,m/1852),heading},shape=liveShape(pose,t.modelId,origin);
  const center={...shape,halfLength:.1,halfWidth:.1};
  if(!own.some(b=>liveShapesConflict([center],[b.shape])))return null;
 }
 const endShape=liveShape({...rotation,heading},t.modelId,origin);
 if(!own.some(b=>liveShapesConflict([{...endShape,halfLength:.1,halfWidth:.1}],[b.shape])))return null;
 // A conservative continuous straight roll rectangle.
 const mid=liveShape({...offset(start,heading,perf.rollM/2/1852),heading},t.modelId,origin);
 mid.halfLength+=perf.rollM/2+2;mid.halfWidth+=2;
 const climbSeconds=Math.ceil(1000/perf.climbFpm*60);
 const clearM=remaining-perf.rollM+model.lengthM+30;
 const climbDistance=Math.max(clearM,perf.targetKt*KT*climbSeconds);
 // Continue at least until 1000 ft AGL and clear of the own runway footprint.
 const handoffSeconds=Math.ceil(climbDistance/(perf.targetKt*KT));
 const handoff=offset(rotation,heading,perf.targetKt*KT*handoffSeconds/1852);
 const climbMid=liveShape({...offset(rotation,heading,perf.targetKt*KT*handoffSeconds/2/1852),heading},t.modelId,origin);
 climbMid.halfLength+=perf.targetKt*KT*handoffSeconds/2+2;climbMid.halfWidth+=2;
 // Keep the runway protected during initial climb; intersecting physical
 // runways are conservatively unavailable while this corridor is occupied.
 const shapes=[...line,mid,climbMid];
 const crossedRunwayKeys=departureIntersectionKeys(key,others,[mid,climbMid],liveShapesConflict);
 if(crossedRunwayKeys===null)return null;
 return {performanceVersion:PERFORMANCE_VERSION,crossedRunwayKeys,airportId:origin.id,modelId:t.modelId,ident,key,heading,start:{lat:start.lat,lng:start.lng},rotation,handoff,runwayEndPoint:{...runway.opposite},perf,handoffSeconds,shapes,lineShapes:line,readyShapes:[liveShape(start,t.modelId,origin)],lineEnd:path.length,fieldFt:field(origin)};
}
export function towerCanGrant(plan,owners,vehicles,id,origin){
 if(!plan||owners.some(o=>o.key===plan.key||intersectionOwnerConflict(plan,o)||liveShapesConflict(o.shapes,plan.shapes)))return false;
 return vehicles.every(v=>v.id===id||!liveShapesConflict(plan.shapes,liveStoppingShapes(v,origin)));
}
export function towerRollPose(plan,elapsed){
 const t=Math.max(0,Math.min(plan.perf.seconds,elapsed)),m=plan.perf.acceleration*t*t/2;
 return {...offset(plan.start,plan.heading,m/1852),heading:plan.heading,groundSpeedKt:plan.perf.acceleration*t/KT,aglFt:0,altitudeFt:plan.fieldFt,airborne:false};
}
export function towerClimbPose(plan,elapsed){
 const t=Math.max(0,Math.min(plan.handoffSeconds,elapsed)),agl=plan.perf.climbFpm*t/60;
 return {...offset(plan.rotation,plan.heading,plan.perf.targetKt*KT*t/1852),heading:plan.heading,groundSpeedKt:plan.perf.targetKt,aglFt:agl,altitudeFt:plan.fieldFt+agl,airborne:true};
}
// Provisional gameplay wake categories, not certified ATC separation.
// A380 is treated separately. Other heavy types use known family identity
// (including 767 variants), not merely wingspan.
export function wakeCategory(modelId){
 if(modelId==="a380-800")return "super";
 if(/^(a30|a31[0]|a33|a34|a35|747|767|777|787|707-320|dc-10|md-11)/.test(modelId))return "heavy";
 return "medium";
}
export function wakeSeconds(leader,follower){
 if(leader==="super")return follower==="super"?90:follower==="heavy"?120:180;
 if(leader==="heavy")return follower==="medium"?120:90;
 return 60;
}
export function towerWakeUntil(state,plan,modelId){
 let until=0;
 for(const r of [...Object.values(state.records),...(state.ghostArchive??[])]){
  const z=r.groundPreview?.tower;
  if(z?.plan.key!==plan.key||plan.airportId!=null&&(z.plan.airportId??r.originId)!==plan.airportId||!Number.isFinite(z.offAt))continue;
  const leader=state.tails.find(t=>t.id===r.aircraftId);
  until=Math.max(until,z.offAt+1000*wakeSeconds(wakeCategory(z.plan.modelId??leader?.modelId??""),wakeCategory(modelId)));
 }
 return until;
}
export function towerOwners(state,airportId=null){
 return [...crossingOwners(state,airportId),...Object.values(state.records).flatMap(r=>{
  const z=r.groundPreview?.tower;if(!z||z.stage==="Handoff"||airportId!=null&&(z.plan.airportId??r.originId)!==airportId)return [];
  const plan=z.plan,shapes=z.stage==="Line-up"?plan.lineShapes:z.stage==="Line-up ready"?plan.readyShapes:plan.shapes;
  const primary={id:r.aircraftId,...plan,airportId:plan.airportId??r.originId,fullShapes:plan.shapes,shapes:shapes||plan.shapes,stage:z.stage,grantedAt:z.grantedAt};
  return [primary,...departureIntersectionOwners(primary)];
 })];
}
const behind=(candidate,leader)=>{
 if(candidate.ident!==leader.ident||turn(candidate.heading,leader.heading)>2)return false;
 return metres(candidate.start,leader.start)>1&&turn(bearing(candidate.start,leader.start),leader.heading)<2;
};
// Admit a follower only behind ALL current same-runway owners, never across
// any of their full departure corridors. Foreign runway protection remains
// conservative. Current aircraft braking envelopes always apply.
export function towerCanLineUp(plan,owners,vehicles,id,origin,conditionalIds=[]){
 if(!plan?.lineShapes||!plan.readyShapes)return false;
 for(const o of owners){
  if(o.id===id)continue;
  const occupied=o.fullShapes||o.shapes;
  if(o.key===plan.key){
   if(conditionalIds.includes(o.id)&&lineUpBehindExit(plan,o))continue;
   if(["Runway crossing","Landing final","Landing roll","Runway exit","Awaiting runway exit","Go-around","Rollout unresolved"].includes(o.stage)||!behind(plan,o)||liveShapesConflict(plan.lineShapes,occupied)||liveShapesConflict(plan.readyShapes,occupied))return false;
  }else if(intersectionOwnerConflict(plan,o)||liveShapesConflict(plan.shapes,occupied))return false;
 }
 // The first entrant must have its full corridor clear, later entrants only
 // their line-up/standing area: the predecessor occupies their future roll.
 const shapes=owners.some(o=>o.key===plan.key)?plan.lineShapes:plan.shapes;
 return vehicles.every(v=>v.id===id||!liveShapesConflict(shapes,liveStoppingShapes(v,origin)));
}
// A completed line-up is past motion, not part of the future takeoff sweep.
// Keep the current standing footprint and the full forward roll/climb corridor.
// Existing serialized plans store the line-up shapes as the prefix of shapes.
// If that layout is not present, retain the conservative original corridor.
function takeoffShapes(plan){
 const all=plan.shapes,line=plan.lineShapes,ready=plan.readyShapes;
 if(!Array.isArray(all)||!Array.isArray(line)||!Array.isArray(ready)||!ready.length||all.length!==line.length+2)return all;
 return [...ready,...all.slice(line.length)];
}
export function towerTakeoffWait(plan,owners,vehicles,id,origin,now,wakeUntil){
 if(now<wakeUntil)return "Wake separation";
 const shapes=takeoffShapes(plan);
 for(const o of owners){
  if(o.id===id)continue;
  if(o.key===plan.key){
   if(["Runway crossing","Landing final","Landing roll","Runway exit","Awaiting runway exit","Go-around","Rollout unresolved"].includes(o.stage)||o.ident!==plan.ident||o.stage==="Takeoff"||o.stage==="Initial climb"||!behind(o,plan))return "Preceding runway traffic";
  }
  if(intersectionOwnerConflict(plan,o)||liveShapesConflict(shapes,o.shapes))return "Runway corridor occupied";
 }
 if(vehicles.some(v=>v.id!==id&&liveShapesConflict(shapes,liveStoppingShapes(v,origin))))return "Runway corridor occupied";
 return null;
}
