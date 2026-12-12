import {getGroundVehicle,gameTugForAircraft} from "./groundVehicles.js";
import {getAircraft} from "./aircraft.js";
import {trimTransparentIcon} from "./aircraftIcons.js";
import {coupledTugPose} from "./towTugPose.js";
const stages=new Set(["Pushback","Coupling tug","Under tow","Holding","Disconnecting tug"]);
// The same provisional game classes are used by the dispatcher and legacy preview.
export const displayTugForAircraft=gameTugForAircraft;
// Stand preview, timed docking and articulated coupled pose; not an independent tug route.
export function groundVehicleMarker(a){
 const preview=!!a?.tugStandPreview&&a?.parked===true&&a.phase==="Parked";
 if(!a||a.airborne===true||!preview&&!stages.has(a.phase)||a.phase==="Holding"&&!a.groundTowActive||!Number.isFinite(a.lat)||Math.abs(a.lat)>89||!Number.isFinite(a.lng)||!Number.isFinite(a.heading))return null;
 const model=getAircraft(a.modelId),vehicle=a.assignedTug?getGroundVehicle(a.assignedTug.vehicleId):displayTugForAircraft(model);
 if(!model||!Number.isFinite(model.lengthM)||!vehicle)return null;
 const pose=coupledTugPose(a,model,vehicle);
 return {id:a.assignedTug?.id??"tug:"+a.id,aircraftId:a.id,vehicleId:vehicle.id,...pose,phase:preview?"Stand preview":a.phase,registration:a.registration??"",assigned:!!a.assignedTug,displayOnly:true};
}
// A conservative parent-centred radius covers every articulated/docking pose
// plus the entire rotated tractor silhouette. Used only for viewport culling.
export function groundVehicleReachM(a){
 const model=getAircraft(a.modelId),v=a.assignedTug?getGroundVehicle(a.assignedTug.vehicleId):displayTugForAircraft(model);
 if(!Number.isFinite(model?.lengthM)||!v)return 0;
 return model.lengthM/2+4+v.lengthM+Math.hypot(v.lengthM,v.widthM)/2+1;
}
// Conservative rotated-icon intersection. Centre need not lie on screen.
export function markerIntersectsViewport(x,y,width,height,radius){
 return [x,y,width,height,radius].every(Number.isFinite)&&radius>=0&&x>=-radius&&x<=width+radius&&y>=-radius&&y<=height+radius;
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
 return URL.createObjectURL(await orientGroundVehicleIcon(await trimTransparentIcon(blob)));
}

// Most imported side-facing silhouettes have their longitudinal axis horizontal.
// Rotate that axis to north before heading rotation; never stretch the bitmap.
export async function orientGroundVehicleIcon(blob){
 if(typeof document==="undefined"||typeof Image==="undefined")return blob;
 const url=URL.createObjectURL(blob);
 try{const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=url;});
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h||w<=h||w*h>8*1024*1024)return blob;
  const canvas=document.createElement("canvas");canvas.width=h;canvas.height=w;const ctx=canvas.getContext("2d");if(!ctx)return blob;
  ctx.translate(0,w);ctx.rotate(-Math.PI/2);ctx.drawImage(img,0,0);
  return await new Promise(resolve=>canvas.toBlob(b=>resolve(b||blob),"image/png"));
 }catch{return blob;}finally{URL.revokeObjectURL(url);}
}
