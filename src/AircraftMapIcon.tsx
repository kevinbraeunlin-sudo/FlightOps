import React,{useEffect,useState} from "react";
import {aircraftIconPath,aircraftIconSize,bundledAircraftIcon} from "./aircraftIcons.js";
import {readLiveryImage,importLiveryZip,localAircraftIconCount} from "./liveryImages.js";
export function AircraftMapIcon({icao,metersPerPixel=1,heading=0,wingtip,detailZoom=false,ground=false}:{ground?:boolean;detailZoom?:boolean;icao:string;metersPerPixel?:number;heading?:number;wingtip?:string}){
 const path=aircraftIconPath(icao),size=aircraftIconSize(icao,metersPerPixel,heading,{wingtip,detailZoom,ground}),[url,setUrl]=useState(""),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,object="",generation=0;const load=()=>{const token=++generation;setUrl("");setFailed(false);if(object){URL.revokeObjectURL(object);object="";}const bundled=bundledAircraftIcon(path);if(bundled){setUrl(import.meta.env.BASE_URL+bundled);return;}if(path)readLiveryImage(path).catch(()=>null).then(blob=>{if(!active||token!==generation)return;if(blob){object=URL.createObjectURL(blob);setUrl(object);}else setUrl(import.meta.env.BASE_URL+path);});};load();window.addEventListener("flightops-liveries",load);return()=>{active=false;window.removeEventListener("flightops-liveries",load);if(object)URL.revokeObjectURL(object);};},[path]);
 if(!size||!path||!url||failed)return null;
 return <img src={url} alt={icao+" map symbol"} onError={()=>setFailed(true)} style={{width:size.widthPx,height:size.heightPx,objectFit:"fill",transform:"rotate("+size.rotationDeg+"deg)",display:"inline-block",flexShrink:0,verticalAlign:"middle",pointerEvents:"none"}}/>;
}
export function AircraftIconImport(){const [count,setCount]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{localAircraftIconCount().then(setCount).catch(()=>{});},[]);
 return <div className="livery-import"><label>Import aircraft map icons ZIP · {count}/14 local icons<input type="file" accept=".zip,application/zip" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);setMessage("");try{const n=await importLiveryZip(file,"aircraft");setCount(await localAircraftIconCount());setMessage(n+" map icons imported for offline use.");}catch(err){setMessage("Import failed: "+String(err));}finally{setBusy(false);}}}/></label>{message&&<small role="status">{message}</small>}</div>;
}
