// Version 3 game calibration, not certified aircraft taxi limits.
import {AIRBUS_PROFILES} from "./airbusProfiles.js";
import {BOEING_PROFILES} from "./boeingProfiles.js";
import {REGIONAL_PROFILES} from "./regionalProfiles.js";
import {MCDONNELL_DOUGLAS_PROFILES} from "./mcdonnellDouglasProfiles.js";
const rows=[
 ["a318-100",14],["a319-100",14],["a220-300",13],["a320-200",12],["a320neo",12],
 ["a321-200",10],["a321neo",10],["a330-200",9],["a330-300",9],["a330-800neo",9],["a330-900neo",9],
 ["a350-900",9],["a350-1000",8],["a380-800",7]
];
export const GROUND_SPEED_PROFILES=Object.freeze(Object.fromEntries([...rows,...Object.entries(AIRBUS_PROFILES).filter(([,p])=>p.profileStatus==="provisional-game-calibration").map(([id,p])=>[id,p.turn90Kt]),...Object.entries({...BOEING_PROFILES,...REGIONAL_PROFILES,...MCDONNELL_DOUGLAS_PROFILES}).map(([id,p])=>[id,p.turn90Kt])].map(([id,turn90Kt])=>[id,Object.freeze({turn90Kt,referenceRadiusM:18})])));
export function groundSpeedProfile(modelId){return Object.hasOwn(GROUND_SPEED_PROFILES,modelId)?GROUND_SPEED_PROFILES[modelId]:null;}
export function groundCurveSpeed(modelId,angleDeg,radiusM,straightKt=22.5){
 const p=groundSpeedProfile(modelId);
 if(!p||!Number.isFinite(angleDeg)||angleDeg<0||angleDeg>180||!Number.isFinite(radiusM)||radiusM<=0||!Number.isFinite(straightKt)||straightKt<20||straightKt>35)throw Error("Invalid ground speed inputs");
 const a=angleDeg,base=p.turn90Kt;
 // Continuous angular cap, plus square-root scaling for geometric curvature.
 // The radius reference is a game calibration; do not infer real operating limits.
 const angleCap=a<=90?straightKt+(base-straightKt)*a/90:base*(1-.45*(a-90)/90);
 const radiusCap=base*Math.sqrt(radiusM/p.referenceRadiusM);
 return Math.min(straightKt,angleCap,radiusCap);
}
