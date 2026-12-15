import React,{useState} from "react";
import type {Profile} from "./AirlineSetup";
import {AIRCRAFT,getAircraft} from "./aircraft.js";
import {airlineCabin,hasAirlineCabin,sameCabin,supportsAirlineCabin} from "./airlineCabins.js";
import {cabinStats,defaultCabin} from "./cabin.js";
import CabinEditor from "./CabinEditor";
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
function AirlineCabinEditor({profile,modelId,busy,act}:{profile:Profile;modelId:string;busy:boolean;act:(a:any)=>Promise<boolean>}){
 const model=getAircraft(modelId)!,saved=airlineCabin(profile,model),explicit=hasAirlineCabin(profile,modelId);
 const [draft,setDraft]=useState(()=>saved),[message,setMessage]=useState("");
 const tails=(profile.fleet||[]).filter(a=>a.modelId===modelId),templates=(profile.aircraftTemplates||[]).filter(t=>t.modelId===modelId);
 const matching=tails.filter(a=>sameCabin(a.cabin??defaultCabin(model),saved)).length;
 const stats=cabinStats(model,draft),changed=!sameCabin(draft,saved);
 return <section><div className="compact-title"><h2>Airline standard cabin</h2><strong>{cabinStats(model,saved).total} seats</strong></div>
 <small>{model.name} · {explicit?"Saved airline standard":"Factory default — no airline standard saved yet"}</small>
 <small>{tails.length?matching+" of "+tails.length+" installed cabins match the current standard.":"No aircraft owned. Configure this type before purchase."}</small>
 <small>New orders and route planning use this standard. Saving it does not refit aircraft, change bookings or charge money.</small>
 {(tails.length>0||templates.length>0)&&<label>Copy existing configuration<select value="" disabled={busy} onChange={e=>{const key=e.target.value;if(key.startsWith("tail:")){const a=tails.find(a=>String(a.id)===key.slice(5));if(a)setDraft(a.cabin??defaultCabin(model));}else if(key.startsWith("template:")){const t=templates[Number(key.slice(9))];if(t)setDraft(t.cabin);}setMessage("");}}><option value="">Select a cabin to copy</option>{tails.map(a=><option key={a.id} value={"tail:"+a.id}>{a.registration}</option>)}{templates.map((t,i)=><option key={t.name} value={"template:"+i}>Template · {t.name}</option>)}</select></label>}
 <CabinEditor model={model} value={draft} onChange={v=>{setDraft(v);setMessage("");}} disabled={busy}/>
 <button className="primary" disabled={busy||!stats.valid||explicit&&!changed} onClick={async()=>{if(await act({type:"saveAirlineCabin",modelId,cabin:draft}))setMessage("Airline standard saved. Existing aircraft unchanged.");else setMessage("Standard not saved.");}}>Save airline standard</button>
 {message&&<small role="status">{message}</small>}
 </section>;
}
export default function GroundOperationsPage({profile,busy,act,go,locked=false}:{profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;go:(id:string)=>void;locked?:boolean}){
 const owned=ownedModelIds(profile),models=AIRCRAFT.filter(m=>supportsAirlineCabin(m)||owned.includes(m.id)).sort((a,b)=>Number(owned.includes(b.id))-Number(owned.includes(a.id))||a.name.localeCompare(b.name));
 const [selected,setSelected]=useState(owned[0]||models[0]?.id||""),[tab,setTab]=useState("cabin"),model=models.find(m=>m.id===selected)??models[0],id=model?.id;
 const canCabin=supportsAirlineCabin(model),canGround=!!id&&owned.includes(id),showCabin=canCabin&&(tab==="cabin"||!canGround);
 return <><section><h2>Aircraft types</h2><small>Configure a type before or after buying aircraft.</small>{model&&<label>Aircraft type<select value={id} onChange={e=>{setSelected(e.target.value);setTab("cabin");}} disabled={busy}>{models.map(m=><option key={m.id} value={m.id}>{m.name} · {owned.includes(m.id)?"Owned":"Market"}</option>)}</select></label>}
 {canCabin&&canGround&&<div className="route-direction-control"><button className={showCabin?"primary":""} onClick={()=>setTab("cabin")}>Cabin configuration</button><button className={!showCabin?"primary":""} onClick={()=>setTab("ground")}>Turnaround</button></div>}</section>
 {id&&showCabin?<AirlineCabinEditor key={id} profile={profile} modelId={id} busy={busy} act={act}/>:id&&canGround?<ProfileEditor key={id} profile={profile} modelId={id} busy={busy} act={act} locked={locked}/>:null}
 {model&&!canGround&&<section><small>Turnaround editing is available after acquiring this type.</small><button onClick={()=>go("Market")}>Aircraft market →</button></section>}</>;
}
