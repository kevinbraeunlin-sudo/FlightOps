// Diagnostic-only native model readiness. No player admission or purchase authority.
// Use the actual model-specific profiles used by gameplay, not manufacturer lists.
import {getAircraft} from "./aircraft.js";
import {groundSpeedProfile} from "./groundSpeedProfiles.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {performanceProfile} from "./flightPerformance.js";
import {towerTakeoffProfile} from "./progressiveTower.js";
const positive=x=>Number.isFinite(x)&&x>0;
export function xpStagedAircraftReadiness(id){
 const m=getAircraft(id),missing=[];
 if(!m)return {supported:false,missing:["catalogue-model"]};
 if(![m.lengthM,m.wingspanM].every(positive))missing.push("dimensions");
 if(!positive(groundSpeedProfile(id)?.turn90Kt))missing.push("ground-speed-profile");
 try{
  const t=taxiDynamics(id,1);
  if(![t.acceleration,t.deceleration,t.straightKt].every(positive))missing.push("taxi-dynamics");
 }catch{missing.push("taxi-dynamics");}
 const p=performanceProfile(id);
 if(![p?.ceilingFt,p?.climbIAS,p?.descentIAS,p?.climbFpm,p?.approachIAS,p?.turboprop?p.cruiseTasKt:p?.cruiseMach].every(positive))missing.push("flight-performance");
 const takeoff=towerTakeoffProfile(id);
 if(![takeoff?.targetKt,takeoff?.seconds,takeoff?.rollM].every(positive))missing.push("tower-takeoff");
 return {supported:missing.length===0,missing};
}
export function xpStagedAircraftSupported(id){return xpStagedAircraftReadiness(id).supported;}
