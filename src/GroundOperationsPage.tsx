import React,{useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {GROUND_TASKS,ownedModelIds,defaultGroundProfile,getGroundProfile,groundProfileStats,validateGroundProfile,resizeGroundProfile} from "./groundTiming.js";
import {learnedGroundService} from "./blockHistory.js";
export function ProfileEditor({profile,modelId,busy,act,locked=false}:{profile:Profile;modelId:string;busy:boolean;act:(a:any)=>Promise<boolean>;locked?:boolean}){
 const saved=getGroundProfile(profile,modelId);
 const [draft,setDraft]=useState(()=>saved),[target,setTarget]=useState<string|null>(null),[message,setMessage]=useState("");
 const model=getAircraft(modelId)!,learn=learnedGroundService(profile.blockHistory||[],modelId);
 let candidate=draft,problem="";
 try{candidate=target===null?validateGroundProfile(draft):resizeGroundProfile(draft,Number(target));}catch(e){problem=e instanceof Error?e.message:String(e);}
 const stats=groundProfileStats(candidate),changed=JSON.stringify(candidate)!==JSON.stringify(saved);
 const patch=(id:string,key:"start"|"duration",value:number)=>{setDraft({...candidate,tasks:candidate.tasks.map(t=>t.id===id?{...t,[key]:value}:t)});setTarget(null);setMessage("");};
 return <section><h2>{model.name}</h2><small>Turnaround applies to every aircraft of this type, at every airport.</small>
 <label>Turnaround (minutes)<input aria-label="Turnaround minutes" type="number" min={1} max={720} step={1} value={target??String(stats.minutes)} disabled={busy||locked} onChange={e=>{setTarget(e.target.value);setMessage("");}}/></label><small>Boarding included · {stats.boarding} min</small>
 {locked&&<small>Profile changes are locked while POE operates. Saved timings can still be viewed.</small>}
 {problem&&<p role="alert" className="error">{problem}. Adjust the turnaround or task timings.</p>}
 <button className="primary" disabled={busy||locked||!!problem||!changed} onClick={async()=>{if(await act({type:"saveGroundProfile",profile:candidate})){setDraft(candidate);setTarget(null);setMessage("Turnaround saved.");}else setMessage("Profile not saved.");}}>Save turnaround</button>{message&&<small role="status">{message}</small>}
 <details><summary>Advanced service timing</summary><small>Start and duration are minutes after gate arrival. Editing turnaround scales the same task profile. No separate turnaround value is saved.</small>
 {GROUND_TASKS.map(k=>{const t=candidate.tasks.find(x=>x.id===k.id)!;if(model.role==="cargo"&&["deboard","clean","catering","board"].includes(k.id))return null;return <div className="cabin-class" key={k.id}><strong>{k.label}</strong><div className="cabin-controls"><label>Start (min)<input type="number" min={0} max={720} step={1} value={t.start} disabled={busy||locked} onChange={e=>patch(k.id,"start",Number(e.target.value))}/></label><label>Duration (min)<input type="number" min={1} max={360} step={1} value={t.duration} disabled={busy||locked} onChange={e=>patch(k.id,"duration",Number(e.target.value))}/></label></div></div>;})}
 <small>{learn.turnaround?"Observed turnaround: "+learn.turnaround.minutes+" min · "+learn.turnaround.samples+" observations":"Awaiting turnaround observations."}</small><button disabled={busy||locked} onClick={()=>{setDraft(defaultGroundProfile(modelId));setTarget(null);setMessage("");}}>Restore type defaults</button></details>
 </section>;
}
export default function GroundOperationsPage({profile,busy,act,go,locked=false}:{profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;go:(id:string)=>void;locked?:boolean}){
 const ids=ownedModelIds(profile),[selected,setSelected]=useState(ids[0]||""),id=ids.includes(selected)?selected:ids[0];
 return <><section><h2>Aircraft type turnaround</h2>{!ids.length?<><p>Buy an aircraft first.</p><button onClick={()=>go("Market")}>Aircraft market →</button></>:<label>Aircraft type<select value={id} onChange={e=>setSelected(e.target.value)} disabled={busy}>{ids.map(id=><option key={id} value={id}>{getAircraft(id)?.name}</option>)}</select></label>}</section>{id&&<ProfileEditor key={id} profile={profile} modelId={id} busy={busy} act={act} locked={locked}/>}</>;
}
