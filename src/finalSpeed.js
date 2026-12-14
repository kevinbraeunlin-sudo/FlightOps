// Game-only indicated speed envelope. Preserve continuous kinematics and
// leave room for modeled deceleration before the stabilized landing segment.
import {casToTas,tasToCas} from "./flightPerformance.js";
export const FINAL_SPEED_RELEASE_NM=3,FINAL_SPEED_STABLE_NM=1.5,FINAL_SPEED_RATE_KT_S=1.5;
export function finalSpeedTarget(vapp,alongNm,pose,nominal,command=null){
 if(!Number.isFinite(command?.speedIasKt))return nominal;
 const altitude=pose.altitudeFt,base=casToTas(vapp,altitude);
 if(![vapp,alongNm,base,pose.groundSpeedKt].every(Number.isFinite))return nominal;
 if(alongNm<=FINAL_SPEED_RELEASE_NM)return Math.min(nominal,vapp);
 // Use only the available distance before the stable segment and the
 // same modeled TAS deceleration rate; a margin covers descent/TAS change.
 const available=Math.max(0,alongNm-FINAL_SPEED_STABLE_NM-.25);
 const maximumTas=Math.sqrt(base*base+2*FINAL_SPEED_RATE_KT_S*available*3600);
 const maxIas=Math.min(180,tasToCas(maximumTas,altitude));
 if(maxIas<vapp)return vapp;
 const requested=Math.max(vapp,Math.min(maxIas,command.speedIasKt));
 // "Maintain" is not permission to accelerate an already slowed final.
 return Math.min(requested,Math.max(vapp,tasToCas(pose.groundSpeedKt,altitude)));
}
