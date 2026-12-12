import React,{useEffect,useState} from "react";
import {version as appVersion} from "../package.json";
import {AIRCRAFT_ICON_PATHS,aircraftIconPath,aircraftIconSize,resolveAircraftIcon} from "./aircraftIcons.js";
import {readLiveryImage,importLiveryZip,localAircraftIconCount} from "./liveryImages.js";
export function AircraftMapIcon({icao,metersPerPixel=1,heading=0,wingtip,detailZoom=false,ground=false,aglFt}:{aglFt?:number;ground?:boolean;detailZoom?:boolean;icao:string;metersPerPixel?:number;heading?:number;wingtip?:string}){
 const path=aircraftIconPath(icao),size=aircraftIconSize(icao,metersPerPixel,heading,{wingtip,detailZoom,ground,aglFt}),[url,setUrl]=useState(""),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,object="",generation=0;const load=()=>{const token=++generation;setUrl("");setFailed(false);if(object){URL.revokeObjectURL(object);object="";}if(path)resolveAircraftIcon(path,readLiveryImage,import.meta.env.BASE_URL).then(url=>{if(!active||token!==generation){if(url.startsWith("blob:"))URL.revokeObjectURL(url);return;}if(url.startsWith("blob:"))object=url;setUrl(url);});};load();window.addEventListener("flightops-liveries",load);return()=>{active=false;window.removeEventListener("flightops-liveries",load);if(object)URL.revokeObjectURL(object);};},[path]);
 if(!size||!path||!url||failed)return null;
 return <img src={url} alt={icao+" map symbol"} onError={()=>setFailed(true)} style={{width:size.widthPx,height:size.heightPx,objectFit:"fill",transform:"rotate("+size.rotationDeg+"deg)",display:"inline-block",flexShrink:0,verticalAlign:"middle",pointerEvents:"none"}}/>;
}
export function AircraftIconImport(){const [count,setCount]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{localAircraftIconCount().then(setCount).catch(()=>{});},[]);
 return <div className="livery-import"><label>Import aircraft map icons ZIP · {count}/{AIRCRAFT_ICON_PATHS.size} local icons<input type="file" accept=".zip,application/zip" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);setMessage("");try{const n=await importLiveryZip(file,"aircraft");setCount(await localAircraftIconCount());setMessage(n+" map icons imported for offline use.");}catch(err){setMessage("Import failed: "+String(err));}finally{setBusy(false);}}}/></label><small>Importer v{appVersion} · CRJ: CRJ2.png, CRJ7.png, CRJ9.png, CRJX.png · Dash 8: DH8A.png, DH8B.png, DH8C.png, DH8D.png. CRJ model-name aliases also accepted.</small>{message&&<small role="status">{message}</small>}</div>;
}
