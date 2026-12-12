import React,{useEffect,useState} from "react";
import {importLiveryZip,readLiveryImage,localLiveryCount} from "./liveryImages.js";
import {liveryPreviewCandidates} from "./liveryPreviewCandidates.js";
export function LiveryPreview({livery,model,small=false}:{livery:any;model?:any;small?:boolean}){
 const candidates=liveryPreviewCandidates(model,livery);
 return <PreviewImage key={JSON.stringify(candidates.map(l=>l.image))} candidates={candidates} small={small} name={livery?.name}/>;
}
function PreviewImage({candidates,small,name}:{candidates:any[];small:boolean;name?:string}){
 const [index,setIndex]=useState(0),[revision,setRevision]=useState(0),[source,setSource]=useState<{path:string;url:string;local:boolean;revision:number}|null>(null);
 const candidate=candidates[index],path=candidate?.image;
 useEffect(()=>{const reload=()=>{setIndex(0);setRevision(n=>n+1);setSource(null);};window.addEventListener("flightops-liveries",reload);return()=>window.removeEventListener("flightops-liveries",reload);},[]);
 useEffect(()=>{
  let active=true,object="";setSource(null);
  if(path)readLiveryImage(path).catch(()=>null).then(blob=>{
   if(!active)return;
   if(blob)object=URL.createObjectURL(blob);
   setSource({path,url:object||import.meta.env.BASE_URL+"liveries/"+path,local:!!object,revision});
  });
  return()=>{active=false;if(object)URL.revokeObjectURL(object);};
 },[path,revision]);
 if(!path)return small?<span className="record-icon" aria-hidden="true">✈</span>:<div className="livery-placeholder">Preview not installed{name?" · "+name:""}</div>;
 if(!source||source.path!==path||source.revision!==revision)return null;
 return <img key={source.url} className={small?"livery-thumb":"livery-preview"} src={source.url} alt={candidate.name} loading="lazy" onError={()=>{
  if(source.local)setSource({...source,local:false,url:import.meta.env.BASE_URL+"liveries/"+path});
  else{setSource(null);setIndex(i=>i+1);}
 }}/>;
}
export function LiveryImport(){const [count,setCount]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 useEffect(()=>{localLiveryCount().then(setCount).catch(()=>{});},[]);
 return <div className="livery-import"><label>Import livery ZIP · {count} local images<input type="file" accept=".zip,application/zip" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);setMessage("");try{const n=await importLiveryZip(file);setCount(await localLiveryCount());setMessage(n+" previews imported for offline use.");}catch(err){setMessage("Import failed: "+String(err));}finally{setBusy(false);}}}/></label>{busy&&<small>Importing previews…</small>}{message&&<small role="status">{message}</small>}</div>;
}
