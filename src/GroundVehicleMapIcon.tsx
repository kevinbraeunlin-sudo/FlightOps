import React,{useEffect,useState} from "react";
import {getGroundVehicle} from "./groundVehicles.js";
import {groundVehicleIconSize,resolveGroundVehicleIcon} from "./groundVehicleMap.js";
import {readLiveryImage} from "./liveryImages.js";
export default function GroundVehicleMapIcon({vehicleId,mpp,heading,overview=false}:{vehicleId:string;mpp:number;heading:number;overview?:boolean}){
 const [url,setUrl]=useState(""),[failed,setFailed]=useState(false);
 const vehicle=getGroundVehicle(vehicleId),size=groundVehicleIconSize(vehicleId,mpp,heading,{overview});
 useEffect(()=>{let active=true,object="",generation=0;
  const load=()=>{const token=++generation;setUrl("");setFailed(false);if(object){URL.revokeObjectURL(object);object="";}
   resolveGroundVehicleIcon(vehicleId,readLiveryImage).then(next=>{if(!active||token!==generation){if(next)URL.revokeObjectURL(next);return;}object=next;setUrl(next);}).catch(()=>{});
  };load();window.addEventListener("flightops-liveries",load);
  return()=>{active=false;window.removeEventListener("flightops-liveries",load);if(object)URL.revokeObjectURL(object);};
 },[vehicleId]);
 if(!vehicle||!size)return null;
 const style={width:size.widthPx,height:size.heightPx,transform:"rotate("+size.rotationDeg+"deg)"};
 return url&&!failed?<img className="ground-vehicle-symbol" alt={vehicle.name} src={url} style={style} onError={()=>setFailed(true)}/>:<span className="ground-vehicle-fallback" style={style} aria-label={vehicle.name}/>;
}
