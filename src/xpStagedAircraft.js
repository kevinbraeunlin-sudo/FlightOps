// Explicit diagnostic-only native model scope. No player admission or purchase authority.
import {getAircraft,NEW_NATIVE_IDS} from "./aircraft.js";
import {groundSpeedProfile} from "./groundSpeedProfiles.js";
import {taxiDynamics} from "./taxiDynamics.js";
export function xpStagedAircraftSupported(id){
 if(["a320-200","777-300er"].includes(id))return true;
 const m=getAircraft(id);
 if((!NEW_NATIVE_IDS.includes(id)&&m?.boeingProfileActive!==true)||m?.profileStatus!=="provisional-game-calibration"||!groundSpeedProfile(id))return false;
 try{const t=taxiDynamics(id,1);return [m.lengthM,m.wingspanM,m.rotationKt,m.takeoffSeconds,m.climbFpm,m.approachIAS,t.acceleration,t.deceleration].every(x=>Number.isFinite(x)&&x>0);}catch{return false;}
}
