import React,{useState,useMemo} from "react";
import FlightGateMap from "./FlightGateMap";
import {planningAircraft} from "./aircraft.js";
import {aircraftGateRule,airportPreference} from "./airportPreferences.js";
import {suitable} from "./gatePlanning.js";
import type {Profile} from "./AirlineSetup";
export default function AircraftGateProfiles({profile,airport,data,stands,busy,act}:{profile:Profile;airport:any;data:any;stands:any[];busy:boolean;act:(a:any)=>void}){
 const models=useMemo(()=>planningAircraft(),[]),[model,setModel]=useState(profile.fleet?.[0]?.modelId||models[0]?.id||"");
 const [draft,setDraft]=useState<string[]|null>(()=>aircraftGateRule(profile,airport.id,model)?.standIds||null),[query,setQuery]=useState(""),[extra,setExtra]=useState<string[]>([]),[copy,setCopy]=useState("");
 const rules=airportPreference(profile,airport.id).aircraftGateRules||[],chosen=models.find(m=>m.id===model);
 const eligible=useMemo(()=>stands.filter(s=>s.position&&s.accessPath?.length&&s.parkingVersion===2&&suitable(s,chosen,true)),[stands,chosen]);
 const available=new Set(eligible.map(s=>s.id)),ids=draft||[],stale=ids.filter(id=>!available.has(id)),matching=eligible.filter(s=>s.label.toLowerCase().includes(query.trim().toLowerCase()));
 const toggle=(id:string)=>setDraft(old=>{const list=old||[];return list.includes(id)?list.filter(x=>x!==id):list.length<2000?[...list,id]:list;});
 const saved=aircraftGateRule(profile,airport.id,model),dirty=JSON.stringify(draft)!==JSON.stringify(saved?.standIds??null);
 const save=()=>{if(extra.length&&!confirm("Replace saved gate rules for "+(extra.length+1)+" aircraft types?"))return;if(draft?.length===0&&!confirm("No parking positions will be allowed for this type. Save restriction?"))return;act({type:"saveAircraftGateRules",airportId:airport.id,modelIds:[model,...extra],standIds:draft});};
 return <details className="homebase-summary"><summary>Aircraft &amp; gates · {rules.length} configured types</summary><small>Shared across airlines. Selected stands are required; known size limits still apply.</small>
 <label>Aircraft type<select value={model} disabled={busy} onChange={e=>{if(dirty&&!confirm("Discard unsaved gate changes?"))return;const id=e.target.value;setModel(id);setDraft(aircraftGateRule(profile,airport.id,id)?.standIds??null);setExtra([]);setCopy("");}}>{models.map(m=><option key={m.id} value={m.id}>{m.name}{rules.some(r=>r.modelId===m.id)?" · Configured":""}</option>)}</select></label>
 <div className="split"><button aria-pressed={draft===null} disabled={busy} onClick={()=>setDraft(null)}>Automatic</button><button aria-pressed={draft!==null} disabled={busy} onClick={()=>setDraft(draft??[])}>Select on map</button></div>
 {draft!==null&&<><label>Find gates<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <FlightGateMap data={data} airport={airport} stands={eligible} selected={ids} query={query} busy={busy} onToggle={toggle}/>
 <div className="compact-title"><strong>{ids.length} allowed</strong><button disabled={busy||matching.length>2000} onClick={()=>setDraft([...new Set([...ids,...matching.map(s=>s.id)])].slice(0,2000))}>Add {query?"matching":"all"}</button><button disabled={busy} onClick={()=>setDraft([])}>Clear</button></div>
 {stale.length>0&&<div role="alert"><small>{stale.length} selected positions missing or incompatible in current map. They remain restricted.</small><button disabled={busy} onClick={()=>setDraft(ids.filter(id=>available.has(id)))}>Remove unavailable</button></div>}
 <details><summary>Gate list</summary><div className="flight-gate-list">{matching.slice(0,100).map(s=><label key={s.id} className="airport-check"><input type="checkbox" checked={ids.includes(s.id)} disabled={busy} onChange={()=>toggle(s.id)}/>{s.label}</label>)}</div></details></>}
 {rules.some(r=>r.modelId!==model)&&<label>Copy from type<select value={copy} disabled={busy} onChange={e=>{const id=e.target.value;setCopy(id);const source=rules.find(r=>r.modelId===id);if(source)setDraft([...source.standIds]);}}><option value="">Select saved profile</option>{rules.filter(r=>r.modelId!==model).map(r=><option key={r.modelId} value={r.modelId}>{models.find(m=>m.id===r.modelId)?.name||r.modelId}</option>)}</select></label>}
 <details><summary>Apply to more aircraft types{extra.length?" · "+extra.length:""}</summary><div className="flight-gate-list">{models.filter(m=>m.id!==model).map(m=><label key={m.id} className="airport-check"><input type="checkbox" checked={extra.includes(m.id)} disabled={busy} onChange={()=>setExtra(old=>old.includes(m.id)?old.filter(x=>x!==m.id):[...old,m.id])}/>{m.name}</label>)}</div></details>
 <button className="primary" disabled={busy||!model||!dirty&&!extra.length} onClick={save}>Save global gate rules</button></details>;
}
