// Explicit diagnostic-only native model scope. No player admission or purchase authority.
import {getAircraft,NEW_NATIVE_IDS} from "./aircraft.js";
import {groundSpeedProfile} from "./groundSpeedProfiles.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {performanceProfile} from "./flightPerformance.js";
import {towerTakeoffProfile} from "./progressiveTower.js";
export function xpStagedAircraftSupported(id){
 if(["a320-200","777-300er"].includes(id))return true;
 const m=getAircraft(id);
 // The existing A380 has its own dimensions, native Ground dynamics and
 // the same provisional airborne/Tower model already used by POE.
 // Permit real-source diagnostic preflight only. No airport, stand,
 // scheduled flight, purchase or production admission is granted here.
 if(id==="a380-800"){
  try{
   const t=taxiDynamics(id,1),p=performanceProfile(id),takeoff=towerTakeoffProfile(id);
   return [m?.lengthM,m?.wingspanM,groundSpeedProfile(id)?.turn90Kt,t?.acceleration,t?.deceleration,p?.cruiseMach,p?.ceilingFt,p?.climbFpm,p?.approachIAS,takeoff?.targetKt,takeoff?.seconds].every(x=>Number.isFinite(x)&&x>0);
  }catch{return false;}
 }
 if((!NEW_NATIVE_IDS.includes(id)&&m?.boeingProfileActive!==true)||m?.profileStatus!=="provisional-game-calibration"||!groundSpeedProfile(id))return false;
 try{const t=taxiDynamics(id,1);return [m.lengthM,m.wingspanM,m.rotationKt,m.takeoffSeconds,m.climbFpm,m.approachIAS,t.acceleration,t.deceleration].every(x=>Number.isFinite(x)&&x>0);}catch{return false;}
}
