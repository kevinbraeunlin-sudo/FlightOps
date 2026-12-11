// Rendering-only articulated nose coupling. The aircraft path remains the
// authoritative shared-controller movement; no independent vehicle motion.
import {getAircraft} from "./aircraft.js";
import {livePose} from "./liveAircraftGround.js";
import {offset,bearing,distance} from "./runwayPlanning.js";
const norm=h=>(h%360+360)%360,delta=(a,b)=>(b-a+540)%360-180;
const nose=(p,length)=>offset(p,p.heading,length/2/1852);
export function towTugHeading(path,s,modelId){
 const model=getAircraft(modelId);
 if(!path?.parts?.length||!Number.isFinite(s)||!Number.isFinite(model?.lengthM))return null;
 const at=Math.max(0,Math.min(path.length,s)),pose=livePose(path,at);
 // Sample the nose trajectory rather than the aircraft centreline: the
 // tractor turns toward the outside of the bend, including reverse travel.
 const lo=Math.max(0,at-.75),hi=Math.min(path.length,at+.75);
 const a=nose(livePose(path,lo),model.lengthM),b=nose(livePose(path,hi),model.lengthM);
 if(distance(a,b)*1852<.01)return norm(pose.heading);
 const tangent=norm(bearing(a,b)+(path.reverse?180:0));
 return norm(pose.heading+Math.max(-45,Math.min(45,delta(pose.heading,tangent))));
}
export function coupledTugPose(aircraft,model,vehicle){
 const heading=norm(aircraft.heading),angle=Number.isFinite(aircraft.towTugHeading)?Math.max(-45,Math.min(45,delta(heading,aircraft.towTugHeading))):0;
 const tugHeading=norm(heading+angle);
 const hitch=offset(aircraft,heading,(model.lengthM/2+1)/1852);
 return {...offset(hitch,tugHeading,vehicle.lengthM/2/1852),heading:tugHeading,articulationDeg:angle};
}
