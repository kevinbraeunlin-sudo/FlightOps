// POE-06 Center II: basic enroute motion with bounded traffic coordination commands.
// No separation clearance, wind, terrain model, real procedures or weight optimization.
import {performanceProfile,pinnedPerformanceVersion,targetTas,casToTas,tasToCas,isa} from "./flightPerformance.js";
import {distance,bearing,offset} from "./runwayPlanning.js";
import {departureHeadingError,departureTurnProfile,departureTurnRate} from "./progressiveDeparture.js";
import {nextWaypoint,advanceWaypointProgress} from "./flightPlanVariants.js";
const copy=x=>JSON.parse(JSON.stringify(x));
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),norm=h=>((h%360)+360)%360;
const valid=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
const validPose=p=>valid(p)&&p.airborne===true&&[p.heading,p.altitudeFt,p.groundSpeedKt].every(Number.isFinite)&&p.groundSpeedKt>0;
export const CENTER_APPROACH_RADIUS_NM=15,CENTER_DESCENT_FPM=1800;
const ACCEL=1.5;
export function centerRemainingNm(pose,progress,dest){
 let remaining=0,from=pose;
 for(let i=progress?.nextIndex??0;i<(progress?.legs.length??0);i++){const point=progress.legs[i].point;remaining+=distance(from,point);from=point;}
 return remaining+distance(from,dest);
}
export function centerCruiseAltitude(nm,initialFt,entryFt,ceilingFt){
 const nominal=nm<70?10000:nm<150?18000:nm<300?26000:nm<1500?34000:38000;
 // Basic distance bands only, not optimized or assigned real-world flight levels.
 return Math.min(ceilingFt,Math.max(initialFt,entryFt,nominal));
}
function descentDistance(alt,entry,gs){return Math.max(0,alt-entry)/CENTER_DESCENT_FPM*gs/60;}
export function beginCenter(handoff,destination,modelId,at){
 const performanceVersion=pinnedPerformanceVersion(handoff),p=performanceProfile(modelId,performanceVersion),pose=handoff?.pose;
 if(handoff?.status!=="Awaiting Center"||handoff.modelId!==modelId||handoff.at!==at||!p||!validPose(pose)||!valid(destination)||!valid(handoff.destination)||distance(destination,handoff.destination)>.01||pose.altitudeFt>p.ceilingFt)throw Error("Invalid Center handoff");
 const dest={lat:destination.lat,lng:destination.lng};
 const elevationKnown=Number.isFinite(destination.elevationFt),fieldFt=elevationKnown?destination.elevationFt:0;
 const approachAltitudeFt=fieldFt+5000;
 if(approachAltitudeFt>p.ceilingFt)throw Error("Approach altitude exceeds modeled ceiling");
 const waypointProgress=handoff.waypointProgress?copy(handoff.waypointProgress):null;
 const remainingNm=centerRemainingNm(pose,waypointProgress,dest);
 const cruiseFt=centerCruiseAltitude(remainingNm,pose.altitudeFt,approachAltitudeFt,p.ceilingFt);
 const near=!nextWaypoint(waypointProgress)&&distance(pose,dest)<=CENTER_APPROACH_RADIUS_NM;
 return {version:1,performanceVersion,stage:near?"Complete":pose.altitudeFt<cruiseFt?"Climb":"Cruise",startedAt:at,lastAt:at,initialPose:{...pose},flightKey:handoff.flightKey,routeId:handoff.routeId,modelId,actualOff:handoff.actualOff,destination:dest,destinationFieldFt:fieldFt,elevationKnown,approachAltitudeFt,cruiseFt,remainingNm,waypointProgress,departureCoordinationUnresolved:!!handoff.coordinationUnresolved,...(near?{completedAt:at,completionReason:"Approach radius",entryHigh:pose.altitudeFt>approachAltitudeFt+500}: {})};
}
export function centerCommandTarget(center,pose,stage,command,p){
 if(stage==="Descent")return center.approachAltitudeFt; // never delay descent with stale cruise orders
 const level=command?.levelFt;
 return Number.isFinite(level)&&level>=Math.max(10000,center.approachAltitudeFt)&&level<=p.ceilingFt?level:center.cruiseFt;
}
export function stepCenter(center,pose,at,command=null){
 if(center.stage==="Complete"||at===center.lastAt)return {center,pose};
 const p=performanceProfile(center.modelId,pinnedPerformanceVersion(center)),turn=departureTurnProfile(center.modelId),dt=(at-center.lastAt)/1000;
 if(!p||!turn||!validPose(pose)||!Number.isFinite(dt)||dt<=0||dt>1)throw Error("Invalid Center motion step");
 let waypointProgress=center.waypointProgress,previous=waypointProgress;
 if(waypointProgress)waypointProgress=advanceWaypointProgress(waypointProgress,pose,center.lastAt);
 const leg=nextWaypoint(waypointProgress),target=leg?.point??center.destination;
 const remainingNm=centerRemainingNm(pose,waypointProgress,center.destination);
 const cruiseSpeed=p.cruiseMach*isa(center.cruiseFt).soundKt;
 const todNm=CENTER_APPROACH_RADIUS_NM+descentDistance(Math.max(pose.altitudeFt,center.cruiseFt),center.approachAltitudeFt,Math.max(pose.groundSpeedKt,cruiseSpeed))+5;
 // Once descent starts keep the phase latched; no oscillating between climb and descent.
 const descending=center.stage==="Descent"||remainingNm<=todNm;
 const level=centerCommandTarget(center,pose,descending?"Descent":"Cruise",command,p);
 const stage=descending?"Descent":pose.altitudeFt<level?"Climb":"Cruise";
 let altitudeFt=pose.altitudeFt;
 const rate=p.climbFpm*(1-.52*clamp(pose.altitudeFt/40000,0,1));
 if(stage==="Climb")altitudeFt=Math.min(level,pose.altitudeFt+rate*dt/60);
 else if(pose.altitudeFt>level)altitudeFt=Math.max(level,pose.altitudeFt-CENTER_DESCENT_FPM*dt/60);
 const targetHeading=bearing(pose,target),error=departureHeadingError(pose.heading,targetHeading);
 let desired=stage==="Cruise"?p.cruiseMach*isa(altitudeFt).soundKt:targetTas(p,stage,altitudeFt,center.destinationFieldFt);
 if(altitudeFt<=10000)desired=Math.min(desired,casToTas(250,altitudeFt));
 if(stage==="Descent"&&remainingNm<=CENTER_APPROACH_RADIUS_NM+12)desired=Math.min(desired,casToTas(250,altitudeFt));
 if(Math.abs(error)>5&&altitudeFt<10000)desired=Math.min(desired,casToTas(turn.turnIasKt,altitudeFt));
 if(Number.isFinite(command?.speedIasKt))desired=Math.min(desired,casToTas(Math.max(210,command.speedIasKt),altitudeFt));
 const speed=pose.groundSpeedKt+clamp(desired-pose.groundSpeedKt,-ACCEL*dt,ACCEL*dt),mean=(pose.groundSpeedKt+speed)/2;
 const delta=clamp(error,-departureTurnRate(mean,turn.bankDeg)*dt,departureTurnRate(mean,turn.bankDeg)*dt);
 const point=offset(pose,norm(pose.heading+delta/2),mean*dt/3600);
 // AGL is an airport-relative display estimate, not terrain clearance. Keep the
 // origin reference during Center so switching controller does not change AGL abruptly.
 const ref=Number.isFinite(center.initialPose.aglFt)?center.initialPose.altitudeFt-center.initialPose.aglFt:center.destinationFieldFt;
 const nextPose={...point,heading:norm(pose.heading+delta),groundSpeedKt:speed,iasKt:tasToCas(speed,altitudeFt),altitudeFt,aglFt:Math.max(0,altitudeFt-ref),airborne:true};
 if(!validPose(nextPose)||!Number.isFinite(nextPose.iasKt))throw Error("Invalid Center computed pose");
 if(waypointProgress&&previous===waypointProgress)waypointProgress=advanceWaypointProgress(waypointProgress,nextPose,at);
 const left=centerRemainingNm(nextPose,waypointProgress,center.destination);
 const complete=!nextWaypoint(waypointProgress)&&distance(nextPose,center.destination)<=CENTER_APPROACH_RADIUS_NM;
 return {pose:nextPose,center:{...center,stage:complete?"Complete":stage,lastAt:at,waypointProgress,remainingNm:left,todNm,targetHeading,clearedAltitudeFt:level,verticalRateFpm:(altitudeFt-pose.altitudeFt)*60/dt,descentStartedAt:center.descentStartedAt??(stage==="Descent"?at:null),...(complete?{completedAt:at,completionReason:"Approach radius",entryHigh:altitudeFt>center.approachAltitudeFt+500}: {})}};
}
export function makeApproachHandoff(center,pose,at){
 if(center.stage!=="Complete"||center.completedAt!==at||!validPose(pose))throw Error("Invalid Approach handoff");
 return {version:1,performanceVersion:pinnedPerformanceVersion(center),status:"Awaiting Approach",at,flightKey:center.flightKey,routeId:center.routeId,modelId:center.modelId,actualOff:center.actualOff,pose:{...pose},destination:{...center.destination},waypointProgress:center.waypointProgress?copy(center.waypointProgress):null,entryHigh:!!center.entryHigh,elevationKnown:center.elevationKnown,departureCoordinationUnresolved:center.departureCoordinationUnresolved,centerCoordinationUnresolved:!!center.coordination?.unresolved};
}
