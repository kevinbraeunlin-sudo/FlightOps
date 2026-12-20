// POE-06 Departure III: deterministic motion, route-directed turns and bounded ATC commands.
// Provisional direct-to navigation, not published SID, separation or arrival clearance.
import {performanceProfile,PERFORMANCE_VERSION,pinnedPerformanceVersion,departureClimbTas,tasToCas,casToTas} from "./flightPerformance.js";
import {offset,bearing,distance} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
import {initWaypointProgress,nextWaypoint,advanceWaypointProgress,WAYPOINT_CAPTURE_NM} from "./flightPlanVariants.js";
const ACCEL_KT_S=1.5,KT=.514444,DEG=Math.PI/180,GRAVITY=9.80665;
export const DEPARTURE_TURN_AGL_FT=1500,DEPARTURE_NEAR_DEST_NM=5;
const norm=h=>((h%360)+360)%360;
export const departureHeadingError=(from,to)=>{
 const error=((norm(to)-norm(from)+540)%360)-180;
 // A numerically exact reciprocal bearing always chooses left, independent of floating-point noise.
 return Math.abs(Math.abs(error)-180)<1e-9?-180:error;
};
const limit=(v,m)=>Math.max(-m,Math.min(m,v));
const validPoint=p=>!!p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
// Bank-derived heading rate (calm-air approximation), limited to 3 degrees/s.
export function departureTurnProfile(modelId){
 const m=getAircraft(modelId);if(!m||!Number.isFinite(m.wingspanM))return null;
 return m.wingspanM>=45?{bankDeg:20,turnIasKt:230}:{bankDeg:25,turnIasKt:220};
}
export function departureTurnRate(gsKt,bankDeg){return Math.min(3,GRAVITY*Math.tan(bankDeg*DEG)/(gsKt*KT)/DEG);}
const finitePose=p=>p?.airborne===true&&[p.lat,p.lng,p.heading,p.groundSpeedKt,p.altitudeFt,p.aglFt].every(Number.isFinite)&&p.groundSpeedKt>0&&p.aglFt>=1000-1e-6;
export function beginDeparture(pose,modelId,at,destination=null,flightPlan=null,performanceVersion=PERFORMANCE_VERSION){
 const p=performanceProfile(modelId,pinnedPerformanceVersion({performanceVersion}));
 if(!finitePose(pose)||!p||!Number.isFinite(p.ceilingFt)||!Number.isFinite(at))throw Error("Invalid Departure handoff pose or performance");
 if(destination!==null&&!validPoint(destination))throw Error("Invalid Departure route destination");
 const fieldFt=pose.altitudeFt-pose.aglFt;
 // 10,000 ft MSL for normal airports; allow an initial climb at high fields.
 const targetAltitudeFt=Math.min(p.ceilingFt,Math.max(10000,fieldFt+3000,pose.altitudeFt));
 if(targetAltitudeFt<pose.altitudeFt)throw Error("Departure handoff above modeled ceiling");
 const waypointProgress=initWaypointProgress(flightPlan);
 const complete=targetAltitudeFt===pose.altitudeFt;
 return {performanceVersion,stage:complete?"Complete":"Climb",startedAt:at,lastAt:at,fieldFt,targetAltitudeFt,initialPose:{...pose},waypointProgress,destination:destination&&{lat:destination.lat,lng:destination.lng},navigation:destination?"Runway heading":"Straight-out",...(complete?{completedAt:at,completionReason:"Initial altitude"}:{})};
}
export function stepDeparture(departure,pose,modelId,at,command=null){
 if(departure.stage!=="Climb"||at===departure.lastAt)return {departure,pose};
 const p=performanceProfile(modelId,pinnedPerformanceVersion(departure)),dt=(at-departure.lastAt)/1000;
 if(!p||!finitePose(pose)||!Number.isFinite(dt)||dt<=0||dt>1)throw Error("Invalid Departure motion step");
 const rate=p.climbFpm*(1-.52*Math.max(0,Math.min(1,pose.altitudeFt/40000)));
 const clearedAltitude=Math.max(pose.altitudeFt,Math.min(departure.targetAltitudeFt,command?.levelFt??Infinity));
 const altitudeFt=Math.min(clearedAltitude,pose.altitudeFt+rate*dt/60);
 // Calm-air approximation: GS = TAS. IAS is derived, not treated as GS.
 const destination=departure.destination;
 let waypointProgress=departure.waypointProgress??null;
 const previousProgress=waypointProgress;
 const vector=Number.isFinite(command?.headingDeg)&&pose.aglFt>=DEPARTURE_TURN_AGL_FT;
 if(!vector&&waypointProgress&&pose.aglFt>=DEPARTURE_TURN_AGL_FT)waypointProgress=advanceWaypointProgress(waypointProgress,pose,departure.lastAt);
 const leg=nextWaypoint(waypointProgress),target=leg?.point??destination,remaining=target?distance(pose,target):Infinity;
 const canTurn=!!target&&pose.aglFt>=DEPARTURE_TURN_AGL_FT&&remaining>(leg?WAYPOINT_CAPTURE_NM:DEPARTURE_NEAR_DEST_NM);
 const targetHeading=vector?norm(command.headingDeg):canTurn?bearing(pose,target):pose.heading;
 const error=departureHeadingError(pose.heading,targetHeading),turn=departureTurnProfile(modelId);
 if(!turn)throw Error("Missing Departure turn profile");
 const turning=(vector||canTurn)&&Math.abs(error)>5;
 const initialIas=tasToCas(departure.initialPose.groundSpeedKt,departure.initialPose.altitudeFt);
 let desired=departureClimbTas(p,altitudeFt,departure.fieldFt,initialIas);
 if(turning)desired=Math.min(desired,casToTas(turn.turnIasKt,altitudeFt));
 if(Number.isFinite(command?.speedIasKt))desired=Math.min(desired,casToTas(command.speedIasKt,altitudeFt));
 const speed=pose.groundSpeedKt+limit(desired-pose.groundSpeedKt,ACCEL_KT_S*dt);
 const meanSpeed=(pose.groundSpeedKt+speed)*.5;
 const change=limit(error,departureTurnRate(meanSpeed,turn.bankDeg)*dt);
 // Move on the midpoint heading, approximating the continuous turn arc per tick.
 const heading=change===0?pose.heading:norm(pose.heading+change);
 const point=offset(pose,norm(pose.heading+change*.5),meanSpeed*dt/3600);
 const nextPose={...point,heading,groundSpeedKt:speed,iasKt:tasToCas(speed,altitudeFt),altitudeFt,aglFt:altitudeFt-departure.fieldFt,airborne:true};
 if(!finitePose(nextPose)||!Number.isFinite(nextPose.iasKt))throw Error("Invalid Departure computed pose");
 if(!vector&&waypointProgress&&previousProgress===waypointProgress&&nextPose.aglFt>=DEPARTURE_TURN_AGL_FT)waypointProgress=advanceWaypointProgress(waypointProgress,nextPose,at);
 const nextLeg=nextWaypoint(waypointProgress),near=!nextLeg&&!!destination&&distance(nextPose,destination)<=DEPARTURE_NEAR_DEST_NM;
 const complete=!vector&&(near||altitudeFt>=departure.targetAltitudeFt);
 const navigation=vector?"ATC departure vector":!target?"Straight-out":near?"Destination vicinity":!canTurn?"Runway heading":leg?"Direct to "+leg.fixIdent:turning?"Turning direct":"Direct to destination";
 return {pose:nextPose,departure:{...departure,waypointProgress,lastAt:at,navigation,targetHeading,turnRateDegS:change/dt,stage:complete?"Complete":"Climb",...(complete?{completedAt:at,completionReason:near?"Destination vicinity":"Initial altitude"}:{})}};
}
