import React,{useEffect,useState} from "react";
import {importLiveryZip,readLiveryImage,localLiveryCount} from "./liveryImages.js";
export function LiveryPreview({livery,small=false}:{livery:any;small?:boolean}){
 const path=livery?.image,[url,setUrl]=useState(""),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,object="",generation=0;const load=()=>{const token=++generation;setFailed(false);setUrl("");if(object){URL.revokeObjectURL(object);object="";}if(path)readLiveryImage(path).catch(()=>null).then(blob=>{if(!active||token!==generation)return;if(blob){object=URL.createObjectURL(blob);setUrl(object);}else setUrl(import.meta.env.BASE_URL+"liveries/"+path);});};load();window.addEventListener("flightops-liveries",load);return()=>{active=false;window.removeEventListener("flightops-liveries",load);if(object)URL.revokeObjectURL(object);};},[path]);
 if(!path||failed)return small?<span className="record-icon" aria-hidden="true">✈</span>:<div className="livery-placeholder">Preview not installed{livery?.name?" · "+livery.name:""}</div>;
 return url?<img className={small?"livery-thumb":"livery-preview"} src={url} alt={livery.name} loading="lazy" onError={()=>setFailed(true)}/>:null;
}
export function LiveryImport(){const [count,setCount]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{localLiveryCount().then(setCount).catch(()=>{});},[]);
 return <div className="livery-import"><label>Import livery ZIP · {count} local images<input type="file" accept=".zip,application/zip" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);setMessage("");try{const n=await importLiveryZip(file);setCount(await localLiveryCount());setMessage(n+" previews imported for offline use.");}catch(err){setMessage("Import failed: "+String(err));}finally{setBusy(false);}}}/></label>{busy&&<small>Importing previews…</small>}{message&&<small role="status">{message}</small>}</div>;
}
