// Game-only indicated speed envelope. Preserve continuous kinematics and
// leave room for modeled deceleration before the stabilized landing segment.
import {casToTas,tasToCas} from "./flightPerformance.js";
export const FINAL_SPEED_RELEASE_NM=3,FINAL_SPEED_STABLE_NM=1.5,FINAL_SPEED_RATE_KT_S=1.5;
export const FINAL_SPEED_OPTIONS=Object.freeze([
 Object.freeze({speedIasKt:200,untilNm:8}),
 Object.freeze({speedIasKt:190,untilNm:6}),
 Object.freeze({speedIasKt:180,untilNm:5}),
 Object.freeze({speedIasKt:170,untilNm:4}),
 Object.freeze({speedIasKt:160,untilNm:3})
]);
export function finalSpeedGate(speed){
 return FINAL_SPEED_OPTIONS.find(x=>speed>=x.speedIasKt)?.untilNm??FINAL_SPEED_RELEASE_NM;
}
export function selectFinalSpeedInstruction(vapp,alongNm,currentIas,requested=200){
 const max=Math.min(200,currentIas+.001,requested+.001);
 const option=FINAL_SPEED_OPTIONS.find(x=>alongNm>x.untilNm&&x.speedIasKt<=max&&x.speedIasKt>=vapp);
 return option?{...option}:{speedIasKt:vapp,untilNm:FINAL_SPEED_RELEASE_NM};
}
// Retain the speed contract across handoff and transient absence of a traffic
// command, but never retain the previous snapshot's separation authorization.
export function retainFinalSpeedInstruction(previous){
 if(!Number.isFinite(previous?.speedIasKt))return null;
 return {speedIasKt:previous.speedIasKt,untilNm:previous.untilNm??finalSpeedGate(previous.speedIasKt),reason:"Continue previous speed instruction"};
}
export function finalSpeedTarget(vapp,alongNm,pose,nominal,command=null){
 if(!Number.isFinite(command?.speedIasKt))return nominal;
 const altitude=pose.altitudeFt,base=casToTas(vapp,altitude);
 if(![vapp,alongNm,base,pose.groundSpeedKt].every(Number.isFinite))return nominal;
 if(alongNm<=FINAL_SPEED_RELEASE_NM)return vapp;
 const untilNm=Number.isFinite(command.untilNm)?Math.max(FINAL_SPEED_RELEASE_NM,command.untilNm):finalSpeedGate(command.speedIasKt);
 const nextBand=FINAL_SPEED_OPTIONS.find(x=>alongNm>x.untilNm)?.speedIasKt??vapp;
 // On release follow a slower band or nominal guidance, not a new acceleration.
 const limit=alongNm>untilNm?command.speedIasKt:Math.min(command.speedIasKt,nominal,nextBand);
 const available=Math.max(0,alongNm-FINAL_SPEED_STABLE_NM-.25);
 const maximumTas=Math.sqrt(base*base+2*FINAL_SPEED_RATE_KT_S*available*3600);
 const maxIas=Math.min(200,tasToCas(maximumTas,altitude));
 const requested=Math.max(vapp,Math.min(maxIas,limit));
 const current=tasToCas(pose.groundSpeedKt,altitude);
 return Math.max(vapp,Math.min(requested,current));
}
