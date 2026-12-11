// Rendering-only articulated nose coupling. The aircraft path remains the
// authoritative shared-controller movement; no independent vehicle routing.
import {getAircraft} from "./aircraft.js";
import {gameTugForAircraft} from "./groundVehicles.js";
import {livePose} from "./liveAircraftGround.js";
import {offset,bearing,distance} from "./runwayPlanning.js";
const norm=h=>(h%360+360)%360,delta=(a,b)=>(b-a+540)%360-180;
const clamp=n=>Math.max(0,Math.min(1,n));
export const TUG_SERVICE_WINDOW_MS=60000,TUG_DOCKING_MS=12000;
// A320-200/A320neo nose gear: 5.07 m behind nose, Airbus AC, May 2023,
// section 2-2-0 p. 6. https://www.airbus.com/sites/default/files/2023-05/Airbus-techdata-AC-A320_0523.pdf
// Other A320-family members retain the previous approximate anchor. The TLD
// cradle-to-centre distance is a provisional visual calibration (not measured
// equipment geometry). Locate the rear cradle close to the back of the icon,
// rather than burying the entire tractor in the aircraft silhouette.
export function tugCouplingGeometry(model,vehicle){
 const cradle=vehicle?.id==="tld_tpx_100_e"&&/^a(?:318|319|320|321)(?:-|neo)/.test(model?.id??"");
 const noseGearM=["a320-200","a320neo"].includes(model.id)?5.07:5.1;
 const hitchM=model.lengthM/2+(cradle?-noseGearM:1);
 const cradleToCenterM=cradle?Math.max(0,vehicle.lengthM/2-.25):vehicle.lengthM/2;
 return {hitchM,cradleToCenterM,standOffM:model.lengthM/2+1+vehicle.lengthM/2+(cradle?0:3),cradle};
}
// Existing persisted service deadlines are the clock, so pause/reload and
// acceleration remain deterministic. No extra timers or save fields.
export function towEngagement(job,at){
 if(!job)return null;
 if(job.stage==="Coupling tug"){
  if(!Number.isFinite(job.until)||!Number.isFinite(at))return 0;
  return clamp((at-(job.until-TUG_SERVICE_WINDOW_MS))/TUG_DOCKING_MS);
 }
 if(job.stage==="Disconnecting tug"){
  if(!Number.isFinite(job.until)||!Number.isFinite(at))return 1;
  return clamp((job.until-at)/TUG_DOCKING_MS);
 }
 return 1;
}
const hitch=(p,length)=>offset(p,p.heading,length/1852);
export function towTugHeading(path,s,modelId){
 const model=getAircraft(modelId),vehicle=gameTugForAircraft(model);
 if(!path?.parts?.length||!Number.isFinite(s)||!Number.isFinite(model?.lengthM)||!vehicle)return null;
 const at=Math.max(0,Math.min(path.length,s)),pose=livePose(path,at),anchor=tugCouplingGeometry(model,vehicle).hitchM;
 // Follow the trajectory of the coupling point, not just aircraft centre.
 const lo=Math.max(0,at-.75),hi=Math.min(path.length,at+.75);
 const a=hitch(livePose(path,lo),anchor),b=hitch(livePose(path,hi),anchor);
 if(distance(a,b)*1852<.01)return norm(pose.heading);
 const tangent=norm(bearing(a,b)+(path.reverse?180:0));
 return norm(pose.heading+Math.max(-45,Math.min(45,delta(pose.heading,tangent))));
}
export function coupledTugPose(aircraft,model,vehicle){
 const geometry=tugCouplingGeometry(model,vehicle),heading=norm(aircraft.heading);
 const engaged=aircraft.tugStandPreview&&aircraft.phase==="Parked"?0:Number.isFinite(aircraft.towEngagement)?clamp(aircraft.towEngagement):aircraft.phase==="Coupling tug"?0:1;
 // Ease in/out during the final metres, with exactly fixed endpoints.
 const blend=engaged*engaged*(3-2*engaged);
 const angle=Number.isFinite(aircraft.towTugHeading)?Math.max(-45,Math.min(45,delta(heading,aircraft.towTugHeading)))*blend:0;
 const tugHeading=norm(heading+angle);
 // Move the rear cradle along the aircraft centreline toward the nose gear.
 // At full engagement the cradle stays on the anchor even during a turn.
 const anchor=geometry.standOffM-geometry.cradleToCenterM+(geometry.hitchM-(geometry.standOffM-geometry.cradleToCenterM))*blend;
 const couplingPoint=hitch(aircraft,anchor);
 return {...offset(couplingPoint,tugHeading,geometry.cradleToCenterM/1852),heading:tugHeading,articulationDeg:angle,couplingProgress:engaged};
}
