import React,{useEffect,useState} from "react";
import {importLiveryZip,readLiveryImage,localLiveryCount} from "./liveryImages.js";
import {liveryPreviewCandidates} from "./liveryCatalog.js";
export function LiveryPreview({livery,model,small=false}:{livery:any;model?:any;small?:boolean}){
 const candidates=liveryPreviewCandidates(livery,model);
 return <PreviewSequence key={JSON.stringify(candidates.map(l=>l.image))} candidates={candidates} small={small} name={livery?.name}/>;
}
function PreviewSequence({candidates,small,name}:{candidates:any[];small:boolean;name?:string}){
 const [index,setIndex]=useState(0),[revision,setRevision]=useState(0);
 useEffect(()=>{const reload=()=>{setIndex(0);setRevision(n=>n+1);};window.addEventListener("flightops-liveries",reload);return()=>window.removeEventListener("flightops-liveries",reload);},[]);
 const current=candidates[index];
 if(!current)return small?<span className="record-icon" aria-hidden="true">✈</span>:<div className="livery-placeholder">Preview not installed{name?" · "+name:""}</div>;
 return <PreviewImage key={current.image+":"+revision} livery={current} small={small} onFailure={()=>setIndex(i=>i+1)}/>;
}
function PreviewImage({livery,small,onFailure}:{livery:any;small:boolean;onFailure:()=>void}){
 const path=livery.image,[url,setUrl]=useState("");
 const bundled=import.meta.env.BASE_URL+"liveries/"+path;
 useEffect(()=>{let active=true,object="";readLiveryImage(path).catch(()=>null).then(blob=>{if(!active)return;if(blob){object=URL.createObjectURL(blob);setUrl(object);}else setUrl(bundled);});return()=>{active=false;if(object)URL.revokeObjectURL(object);};},[path,bundled]);
 return url?<img className={small?"livery-thumb":"livery-preview"} src={url} alt={livery.name} loading="lazy" onError={()=>{if(url!==bundled)setUrl(bundled);else onFailure();}}/>:null;
}
export function LiveryImport(){const [count,setCount]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{localLiveryCount().then(setCount).catch(()=>{});},[]);
 return <div className="livery-import"><label>Import livery ZIP · {count} local images<input type="file" accept=".zip,application/zip" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);setMessage("");try{const n=await importLiveryZip(file);setCount(await localLiveryCount());setMessage(n+" previews imported for offline use.");}catch(err){setMessage("Import failed: "+String(err));}finally{setBusy(false);}}}/></label>{busy&&<small>Importing previews…</small>}{message&&<small role="status">{message}</small>}</div>;
}
