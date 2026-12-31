// Frozen v1 game calibration, NOT measured or certified aircraft performance.
// Each row: nominal taxi acceleration, service deceleration (m/s²), straight taxi cap (kt).
// Do not change v1 values; add another version for later calibrated profiles.
import {AIRBUS_PROFILES} from "./airbusProfiles.js";
import {BOEING_PROFILES} from "./boeingProfiles.js";
import {REGIONAL_PROFILES} from "./regionalProfiles.js";
import {MCDONNELL_DOUGLAS_PROFILES} from "./mcdonnellDouglasProfiles.js";
const taxiRows=Object.freeze({
 "a318-100":[.55,.80,25],"a319-100":[.52,.76,25],"a220-300":[.53,.76,25],
 "a320-200":[.48,.70,25],"a320neo":[.48,.70,25],
 "a321-200":[.43,.64,24],"a321neo":[.43,.64,24],
 "a330-200":[.37,.56,22],"a330-300":[.36,.55,22],
 "a330-800neo":[.37,.56,22],"a330-900neo":[.35,.54,22],
 "a350-900":[.35,.53,22],"a350-1000":[.32,.50,21],
 "a380-800":[.28,.45,20],
 ...Object.fromEntries(Object.entries(AIRBUS_PROFILES).filter(([,p])=>p.profileStatus==="provisional-game-calibration").map(([id,p])=>[id,[p.acceleration,p.deceleration,p.straightKt]])),
 ...Object.fromEntries(Object.entries({...BOEING_PROFILES,...REGIONAL_PROFILES,...MCDONNELL_DOUGLAS_PROFILES}).map(([id,p])=>[id,[p.acceleration,p.deceleration,p.straightKt]]))
});
export const TAXI_DYNAMICS_VERSION=1;
export function taxiDynamics(modelId,version=0){
 if(version===0)return {acceleration:.45,deceleration:.65,straightKt:25};
 if(version!==1||!Object.hasOwn(taxiRows,modelId))throw Error("Unsupported taxi dynamics profile");
 const [acceleration,deceleration,straightKt]=taxiRows[modelId];
 return {acceleration,deceleration,straightKt};
}
// Future mass input adapter only. Not used in dispatch yet.
export function estimatedMassTaxiDynamics(modelId,massKg,referenceKg){
 const p=taxiDynamics(modelId,1),a=AIRBUS_PROFILES[modelId];
 if(!a||![massKg,referenceKg].every(m=>Number.isFinite(m)&&m>=a.emptyWeightKg&&m<=a.mtowKg))throw Error("Invalid estimated taxi mass");
 const factor=Math.max(.75,Math.min(1.25,referenceKg/massKg));
 return {...p,acceleration:p.acceleration*factor,deceleration:p.deceleration*factor,estimated:true};
}
export function validateTaxiDynamicsVersion(raw,modelId){
 if(raw==null)return 0;
 if(raw!==1)throw Error("Invalid taxi dynamics version");
 taxiDynamics(modelId,raw);return raw;
}
