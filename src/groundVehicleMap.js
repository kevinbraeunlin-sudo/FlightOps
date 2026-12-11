import {getGroundVehicle} from "./groundVehicles.js";
import {getAircraft} from "./aircraft.js";
import {trimTransparentIcon} from "./aircraftIcons.js";
const DEG=Math.PI/180,R=6378137;
const stages=new Set(["Pushback","Coupling tug","Under tow","Holding","Disconnecting tug"]);
// Display assignment only. Not a dispatch/capacity decision: no tug inventory yet.
export function displayTugForAircraft(model){
 if(!model||!Number.isFinite(model.lengthM)||model.lengthM<=0||!Number.isFinite(model.wingspanM)||model.wingspanM<=0)return null;
 if(model.id==="a380-800"||model.id.startsWith("747-")||model.id==="747sp"||model.wingspanM>=65)return getGroundVehicle("jbt_b1200");
 if(model.wingspanM>36||model.role==="wide"||model.role==="cargo")return getGroundVehicle("gs_td400");
 return getGroundVehicle(model.role==="regional"&&model.wingspanM<=30?"schopf_f59":"tld_tpx_100_e");
}
// Schematic coupled pose on existing aircraft centerline; actual hitch/axle kinematics follow later.
export function groundVehicleMarker(a){
 if(!a||a.airborne===true||!stages.has(a.phase)||a.phase==="Holding"&&!a.groundTowActive||!Number.isFinite(a.lat)||Math.abs(a.lat)>89||!Number.isFinite(a.lng)||!Number.isFinite(a.heading))return null;
 const model=getAircraft(a.modelId),vehicle=displayTugForAircraft(model);
 if(!vehicle)return null;
 const heading=((a.heading%360)+360)%360,angle=heading*DEG,d=model.lengthM/2+vehicle.lengthM/2+1;
 const lat=a.lat+Math.cos(angle)*d/R/DEG,lng=((a.lng+Math.sin(angle)*d/R/DEG/Math.cos(a.lat*DEG)+540)%360)-180;
 return {id:"tug:"+a.id,aircraftId:a.id,vehicleId:vehicle.id,lat,lng,heading,phase:a.phase,registration:a.registration??"",displayOnly:true};
}
export function groundVehicleMarkers(aircraft){return (aircraft??[]).map(groundVehicleMarker).filter(Boolean);}
export function groundVehicleIconSize(id,mpp,heading,{overview=false}={}){
 const v=getGroundVehicle(id);if(!v||!Number.isFinite(mpp)||mpp<=0||!Number.isFinite(heading))return null;
 // True physical scale at airport zoom, schematic minimum only on offline world overview.
 const scale=overview?Math.max(1/mpp,10/7.65):1/mpp;
 return {widthPx:v.widthM*scale,heightPx:v.lengthM*scale,rotationDeg:((heading%360)+360)%360};
}
export async function resolveGroundVehicleIcon(id,readImage){
 const v=getGroundVehicle(id);if(!v)return "";
 const blob=await Promise.resolve().then(()=>readImage(v.iconPath)).catch(()=>null);
 if(!blob)return "";
 return URL.createObjectURL(await trimTransparentIcon(blob));
}
