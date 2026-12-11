import React,{useEffect,useState} from "react";
import {version as appVersion} from "../package.json";
import {GROUND_VEHICLES,GROUND_VEHICLE_ICON_PATHS} from "./groundVehicles.js";
import {readLiveryImage,importLiveryZip,localGroundVehicleIconCount} from "./liveryImages.js";
import {resolveGroundVehicleIcon} from "./groundVehicleMap.js";
function VehiclePreview({vehicle,revision}:{vehicle:any;revision:number}){
 const [url,setUrl]=useState(""),[failed,setFailed]=useState(false),[loaded,setLoaded]=useState(false);
 useEffect(()=>{
  let active=true,object="";setUrl("");setFailed(false);setLoaded(false);
  resolveGroundVehicleIcon(vehicle.id,readLiveryImage).then(next=>{
   if(!active){if(next)URL.revokeObjectURL(next);return;}
   if(next){object=next;setUrl(object);}
   setLoaded(true);
  }).catch(()=>{if(active){setFailed(true);setLoaded(true);}});
  return()=>{active=false;if(object)URL.revokeObjectURL(object);};
 },[vehicle.id,revision]);
 return <div className="compact-record" style={{display:"flex",alignItems:"center",gap:12}}>
  <span style={{width:56,height:56,display:"grid",placeItems:"center",flexShrink:0}}>
   {url&&!failed?<img src={url} alt={vehicle.name+" map symbol"} onError={()=>setFailed(true)} style={{width:56,height:56,objectFit:"contain"}}/>:<span aria-hidden="true">—</span>}
  </span>
  <span className="record-main"><strong>{vehicle.name}</strong><small>{vehicle.classLabel} · {!loaded?"Checking…":failed?"Image unavailable":url?"Installed":"Not installed"}</small><small>{vehicle.id}.png · {vehicle.dimensionEstimated?"≈ ":""}{vehicle.lengthM} × {vehicle.widthM} m</small></span>
 </div>;
}
export default function GroundVehicleImport(){
 const [count,setCount]=useState<number|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;localGroundVehicleIconCount().then(n=>{if(active)setCount(n);}).catch(()=>{if(active)setMessage("Local image storage unavailable.");});return()=>{active=false;};},[]);
 return <section className="ground-vehicle-assets"><details>
  <summary>Ground Vehicles · {count===null?"—":count}/{GROUND_VEHICLE_ICON_PATHS.size} local icons</summary>
  <p>Install pushback tug map symbols. Parked aircraft display stationary tug previews on the normal map. Stand transfers animate docking at the nose and withdrawal after uncoupling, with articulated turns. No independent approach or return.</p>
  <div className="livery-import"><label>Import ground vehicle icons ZIP<input aria-label="Import ground vehicle icons ZIP" type="file" accept=".zip,application/zip" disabled={busy} onChange={async e=>{
   const file=e.target.files?.[0];e.target.value="";if(!file)return;
   setBusy(true);setMessage("");
   try{const n=await importLiveryZip(file,"ground");setRevision(v=>v+1);setCount(await localGroundVehicleIconCount());setMessage(n+" ground vehicle icons imported for offline use.");}
   catch(err){setMessage("Import failed: "+String(err));}finally{setBusy(false);}
  }}/></label><small>Importer v{appVersion} · PNG files · individual imports may be partial.</small>{busy&&<small>Importing icons…</small>}{message&&<small role="status">{message}</small>}</div>
  {GROUND_VEHICLES.map(vehicle=><VehiclePreview key={vehicle.id} vehicle={vehicle} revision={revision}/>)}
 </details></section>;
}
