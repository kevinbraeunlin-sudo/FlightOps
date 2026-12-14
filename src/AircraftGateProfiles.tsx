import React,{useState,useMemo,useEffect,useRef} from "react";
import {planningAircraft} from "./aircraft.js";
import {aircraftGateRule,airportPreference} from "./airportPreferences.js";
import {standCapacitySuitable} from "./gatePlanning.js";
import type {Profile} from "./AirlineSetup";
export default function AircraftGateProfiles({profile,airport,stands,busy,act,active,mapPick,onMapSelection}:{profile:Profile;airport:any;stands:any[];busy:boolean;act:(a:any)=>void;active:boolean;mapPick:{id:string;seq:number}|null;onMapSelection:(s:{selected:string[];eligible:string[];unconnected?:string[]}|null)=>void}){
 const models=useMemo(()=>planningAircraft(),[]),[model,setModel]=useState(profile.fleet?.[0]?.modelId||models[0]?.id||"");
 const [draft,setDraft]=useState<string[]|null>(()=>aircraftGateRule(profile,airport.id,model)?.standIds||null),[query,setQuery]=useState(""),[extra,setExtra]=useState<string[]>([]),[copy,setCopy]=useState("");
 const rules=airportPreference(profile,airport.id).aircraftGateRules||[],chosen=models.find(m=>m.id===model);
 const eligible=useMemo(()=>stands.filter(s=>standCapacitySuitable(s,chosen,true)),[stands,chosen]);
 const unconnected=useMemo(()=>eligible.filter(s=>!s.position||!s.accessPath?.length||s.parkingVersion!==2).map(s=>s.id),[eligible]);
 const unconnectedSet=new Set(unconnected);
 const available=new Set(eligible.map(s=>s.id)),ids=draft||[],stale=ids.filter(id=>!available.has(id)),matching=eligible.filter(s=>s.label.toLowerCase().includes(query.trim().toLowerCase()));
 const toggle=(id:string)=>setDraft(old=>{const list=old||[];return list.includes(id)?list.filter(x=>x!==id):list.length<2000?[...list,id]:list;});
 const lastPick=useRef<number|null>(null);
 useEffect(()=>{if(!mapPick||lastPick.current===mapPick.seq)return;lastPick.current=mapPick.seq;if(active&&!busy&&draft!==null&&available.has(mapPick.id))toggle(mapPick.id);},[mapPick]);
 const mapEligible=useMemo(()=>eligible.filter(s=>s.label.toLowerCase().includes(query.trim().toLowerCase())).map(s=>s.id),[eligible,query]);
 useEffect(()=>{onMapSelection(active&&draft!==null?{selected:draft,eligible:[...new Set([...mapEligible,...draft.filter(id=>available.has(id))])],unconnected}:null);},[active,draft,mapEligible,unconnected,onMapSelection]);
 const saved=aircraftGateRule(profile,airport.id,model),dirty=JSON.stringify(draft)!==JSON.stringify(saved?.standIds??null);
 const save=()=>{if(extra.length&&!confirm("Replace saved gate rules for "+(extra.length+1)+" aircraft types?"))return;if(draft?.length===0&&!confirm("No parking positions will be allowed for this type. Save restriction?"))return;if(draft?.some(id=>unconnectedSet.has(id))&&!confirm("Some selected stands lack a mapped lead-in. Save the preference? They cannot be assigned until their taxi connection is available."))return;act({type:"saveAircraftGateRules",airportId:airport.id,modelIds:[model,...extra],standIds:draft});};
 return <div className="homebase-summary"><strong>Aircraft &amp; gates · {rules.length} configured types</strong><small>Shared across airlines · aircraft compatibility only. Set preferred gates separately when creating or editing a flight.</small>
 <label>Aircraft type<select value={model} disabled={busy} onChange={e=>{if(dirty&&!confirm("Discard unsaved gate changes?"))return;const id=e.target.value;setModel(id);setDraft(aircraftGateRule(profile,airport.id,id)?.standIds??null);setExtra([]);setCopy("");}}>{models.map(m=><option key={m.id} value={m.id}>{m.name}{rules.some(r=>r.modelId===m.id)?" · Configured":""}</option>)}</select></label>
 <div className="split"><button className={draft===null?"primary":""} aria-pressed={draft===null} disabled={busy} onClick={()=>setDraft(null)}>Automatic</button><button className={draft!==null?"primary":""} aria-pressed={draft!==null} disabled={busy} onClick={()=>setDraft(draft??[])}>Select on map</button></div>
 {draft!==null&&<><label>Find gates<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <small>Tap parking positions or matching gate labels. Green = selected; amber = lead-in missing; grey = unavailable.</small>
 <div className="compact-title"><strong>{ids.length} allowed</strong><button disabled={busy||matching.length>2000} onClick={()=>setDraft([...new Set([...ids,...matching.map(s=>s.id)])].slice(0,2000))}>Add {query?"matching":"all"}</button><button disabled={busy} onClick={()=>setDraft([])}>Clear</button></div>
 {ids.some(id=>unconnectedSet.has(id))&&<small role="status" className="ops-warn">{ids.filter(id=>unconnectedSet.has(id)).length} selected stands lack a mapped lead-in · not dispatchable yet.</small>}
 {stale.length>0&&<div role="alert"><small>{stale.length} selected positions missing or incompatible in current map. They remain restricted.</small><button disabled={busy} onClick={()=>setDraft(ids.filter(id=>available.has(id)))}>Remove unavailable</button></div>}
 <details><summary>Gate list</summary><div className="flight-gate-list">{matching.slice(0,100).map(s=><label key={s.id} className="airport-check"><input type="checkbox" checked={ids.includes(s.id)} disabled={busy} onChange={()=>toggle(s.id)}/>{s.label}{unconnectedSet.has(s.id)?" · lead-in missing":""}</label>)}</div></details></>}
 {rules.some(r=>r.modelId!==model)&&<label>Copy from type<select value={copy} disabled={busy} onChange={e=>{const id=e.target.value;setCopy(id);const source=rules.find(r=>r.modelId===id);if(source)setDraft([...source.standIds]);}}><option value="">Select saved profile</option>{rules.filter(r=>r.modelId!==model).map(r=><option key={r.modelId} value={r.modelId}>{models.find(m=>m.id===r.modelId)?.name||r.modelId}</option>)}</select></label>}
 <details><summary>Apply to more aircraft types{extra.length?" · "+extra.length:""}</summary><div className="flight-gate-list">{models.filter(m=>m.id!==model).map(m=><label key={m.id} className="airport-check"><input type="checkbox" checked={extra.includes(m.id)} disabled={busy} onChange={()=>setExtra(old=>old.includes(m.id)?old.filter(x=>x!==m.id):[...old,m.id])}/>{m.name}</label>)}</div></details>
 <button className="primary" disabled={busy||!model||!dirty&&!extra.length} onClick={save}>Save aircraft compatibility</button></div>;
}
