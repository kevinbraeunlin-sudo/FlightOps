import React,{useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {GROUND_TASKS,ownedModelIds,defaultGroundProfile,getGroundProfile,groundProfileStats,validateGroundProfile} from "./groundTiming.js";
import {learnedGroundService} from "./blockHistory.js";
const COLORS=["#589bc5","#8e9cbd","#76a8a0","#b9a170","#d1a459","#8e9cbd","#319e81","#ad94da"];
const duration=(m:number)=>Math.floor(m/60)+"h "+String(m%60).padStart(2,"0")+"m";
function ProfileEditor({profile,modelId,busy,act}:{profile:Profile;modelId:string;busy:boolean;act:(a:any)=>Promise<boolean>}){
 const [draft,setDraft]=useState(()=>getGroundProfile(profile,modelId));
 const model=getAircraft(modelId)!,stats=groundProfileStats(draft),learn=learnedGroundService(profile.blockHistory||[],modelId);
 let problem="";try{validateGroundProfile(draft);}catch(e){problem=e instanceof Error?e.message:String(e);}
 const active=draft.tasks.filter(t=>t.duration>0);
 const max=Math.max(1,stats.minutes);
 const patch=(id:string,key:"start"|"duration",value:number)=>setDraft(old=>({...old,tasks:old.tasks.map(t=>t.id===id?{...t,[key]:value}:t)}));
 return <section><h2>{model.name}</h2><p>Ground profile · all airports · all aircraft of this type</p><div className="split"><div><small>Planned turnaround</small><strong>{duration(stats.minutes)}</strong></div><div><small>Boarding included</small><strong>{stats.boarding} min</strong></div></div>
 <div style={{overflowX:"auto"}}><svg viewBox="0 0 360 245" width="100%" role="img" aria-label="Ground servicing timeline">{[0,.25,.5,.75,1].map(n=><g key={n}><line x1={120+n*225} y1={22} x2={120+n*225} y2={238} stroke="currentColor" opacity=".18"/><text x={120+n*225} y={14} fill="currentColor" textAnchor="middle" fontSize="10">{Math.round(n*max)}</text></g>)}{GROUND_TASKS.map((k,i)=>{const t=draft.tasks.find(x=>x.id===k.id)!;return <g key={k.id}><text x="0" y={38+i*26} fontSize="10" fill="currentColor">{k.label}</text><rect x={120+t.start/max*225} y={26+i*26} width={t.duration/max*225} height="18" rx="3" fill={COLORS[i]}/></g>;})}</svg></div>
 <p className="hint">All times are minutes after gate arrival (IN). Independent tasks overlap. Boarding follows the configured passenger-service tasks and refueling; final checks follow all tasks. These are conservative game rules, not real-world operating instructions.</p>
 {GROUND_TASKS.map(k=>{const t=draft.tasks.find(x=>x.id===k.id)!;if(model.role==="cargo"&&["deboard","clean","catering","board"].includes(k.id))return null;return <div className="cabin-class" key={k.id}><strong>{k.label}</strong><div className="cabin-controls"><label>Start (min)<input type="number" min={0} max={720} step={1} value={t.start} disabled={busy} onChange={e=>patch(k.id,"start",Number(e.target.value))}/></label><label>Duration (min)<input type="number" min={1} max={360} step={1} value={t.duration} disabled={busy} onChange={e=>patch(k.id,"duration",Number(e.target.value))}/></label></div><small>End: {t.start+t.duration} min after IN</small></div>;})}
 <h3>Learned recommendations</h3><p>{learn.turnaround?"Turnaround: "+learn.turnaround.minutes+" min · "+learn.turnaround.samples+" "+learn.turnaround.source+" observations":"Turnaround: awaiting completed-flight measurements."}</p><p>{learn.boarding?"Boarding: "+learn.boarding.minutes+" min · "+learn.boarding.samples+" "+learn.boarding.source+" observations":"Boarding: awaiting measurements."}</p><p className="hint">Learned recommendations do not silently overwrite your custom profile. Future flight completion must supply actual phase timestamps; individual task learning follows later.</p>
 {problem&&<p role="alert" className="error">{problem}</p>}<button disabled={busy} onClick={()=>setDraft(defaultGroundProfile(modelId))}>Restore type defaults</button><button className="primary" disabled={busy||!!problem} onClick={()=>act({type:"saveGroundProfile",profile:draft})}>Save ground profile</button></section>;
}
export default function GroundOperationsPage({profile,busy,act,go}:{profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>;go:(id:string)=>void}){
 const ids=ownedModelIds(profile),[selected,setSelected]=useState(ids[0]||"");
 return <><section><p className="eyebrow">AIRLINE OPERATIONS SETTINGS</p><h2>Ground operations</h2><p>Configure handling timelines per owned aircraft type. All stations use the same profile.</p>{!ids.length?<><p>Acquire an aircraft first.</p><button onClick={()=>go("Market")}>Aircraft market →</button></>:<label>Aircraft type<select value={ids.includes(selected)?selected:ids[0]} onChange={e=>setSelected(e.target.value)} disabled={busy}>{ids.map(id=><option key={id} value={id}>{getAircraft(id)?.name}</option>)}</select></label>}<button onClick={()=>go("Airline")}>Airline settings</button></section>{ids.length>0&&<ProfileEditor key={ids.includes(selected)?selected:ids[0]} profile={profile} modelId={ids.includes(selected)?selected:ids[0]} busy={busy} act={act}/>}</>;
}
