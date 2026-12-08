// POE-06 Departure I: deterministic game motion from the actual Tower pose.
// Straight-out initial climb only; no SID, separation, Center clearance or arrivals.
import {performanceProfile,targetTas,tasToCas} from "./flightPerformance.js";
import {offset} from "./runwayPlanning.js";
const ACCEL_KT_S=1.5;
const finitePose=p=>p?.airborne===true&&[p.lat,p.lng,p.heading,p.groundSpeedKt,p.altitudeFt,p.aglFt].every(Number.isFinite)&&p.groundSpeedKt>0&&p.aglFt>=1000-1e-6;
export function beginDeparture(pose,modelId,at){
 const p=performanceProfile(modelId);
 if(!finitePose(pose)||!p||!Number.isFinite(p.ceilingFt)||!Number.isFinite(at))throw Error("Invalid Departure handoff pose or performance");
 const fieldFt=pose.altitudeFt-pose.aglFt;
 // 10,000 ft MSL for normal airports; allow an initial climb at high fields.
 const targetAltitudeFt=Math.min(p.ceilingFt,Math.max(10000,fieldFt+3000,pose.altitudeFt));
 if(targetAltitudeFt<pose.altitudeFt)throw Error("Departure handoff above modeled ceiling");
 return {stage:targetAltitudeFt===pose.altitudeFt?"Complete":"Climb",startedAt:at,lastAt:at,fieldFt,targetAltitudeFt,initialPose:{...pose},...(targetAltitudeFt===pose.altitudeFt?{completedAt:at}:{})};
}
export function stepDeparture(departure,pose,modelId,at){
 if(departure.stage!=="Climb"||at===departure.lastAt)return {departure,pose};
 const p=performanceProfile(modelId),dt=(at-departure.lastAt)/1000;
 if(!p||!finitePose(pose)||!Number.isFinite(dt)||dt<=0||dt>1)throw Error("Invalid Departure motion step");
 const rate=p.climbFpm*(1-.52*Math.max(0,Math.min(1,pose.altitudeFt/40000)));
 const altitudeFt=Math.min(departure.targetAltitudeFt,pose.altitudeFt+rate*dt/60);
 // Calm-air approximation: GS = TAS. IAS is derived, not treated as GS.
 const desired=targetTas(p,"Climb",altitudeFt,departure.fieldFt);
 const speed=pose.groundSpeedKt+Math.max(-ACCEL_KT_S*dt,Math.min(ACCEL_KT_S*dt,desired-pose.groundSpeedKt));
 const point=offset(pose,pose.heading,(pose.groundSpeedKt+speed)*.5*dt/3600);
 const nextPose={...point,heading:pose.heading,groundSpeedKt:speed,iasKt:tasToCas(speed,altitudeFt),altitudeFt,aglFt:altitudeFt-departure.fieldFt,airborne:true};
 if(!finitePose(nextPose)||!Number.isFinite(nextPose.iasKt))throw Error("Invalid Departure computed pose");
 const complete=altitudeFt>=departure.targetAltitudeFt;
 return {pose:nextPose,departure:{...departure,lastAt:at,stage:complete?"Complete":"Climb",...(complete?{completedAt:at}:{})}};
}
