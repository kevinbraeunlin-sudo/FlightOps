import FlightGateMap from "./FlightGateMap";
import React,{useEffect,useMemo,useState} from "react";
import {readInfrastructure} from "./infrastructureClient.js";
import {standCatalog,standTypeCompatibility} from "./gatePlanning.js";
import {airportPreference} from "./airportPreferences.js";
import type {Homebase,Profile} from "./AirlineSetup";
type Choice={group?:string;ids?:string[];restricted?:boolean};
export default function FlightGatePicker({label,airport,profile,value,onChange,busy,modelIds=[],arrival=false}:{arrival?:boolean;modelIds?:string[];label:string;airport:Homebase;profile:Profile;value:Choice;onChange:(c:Choice)=>void;busy:boolean}){
 const [open,setOpen]=useState(false),[query,setQuery]=useState(""),[data,setData]=useState<any>(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
 const groups:{name:string;standIds:string[]}[]=airportPreference(profile,airport.id).gateProfiles||[],ids=value.ids||[];
 useEffect(()=>{if(!open)return;let live=true;setLoading(true);setError("");readInfrastructure(airport).then(r=>{if(!live)return;setData(r.data);if(!r.data)setError(r.persistent?"No downloaded airport package. Automatic assignment or saved groups remain available.":"Local airport data could not be read.");}).catch(e=>{if(live)setError(String(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[open,airport.id,attempt]);
 const stands=useMemo(()=>data?standCatalog(data,airport.icao||airport.ident,profile).filter(s=>s.parkingVersion===2&&s.position&&s.accessPath?.length&&(!modelIds.length||modelIds.some(id=>standTypeCompatibility(profile,airport.id,id,s).ok))).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})):[],[data,airport.id,profile.airportPreferences,modelIds]);
 const byId=new Map(stands.map(s=>[s.id,s])),visible=stands.filter(s=>s.label.toLowerCase().includes(query.trim().toLowerCase()));
 const update=(next:string[])=>onChange({ids:next.length?next:undefined,...(arrival&&next.length?{restricted:ids.length?value.restricted===true:false}:{})});
 return <div className="flight-gate-picker">
 <label>{label} · {airport.iata||airport.icao||airport.ident}<select disabled={busy} value={value.group?"group:"+value.group:ids.length||open?"selected":"auto"} onChange={e=>{const v=e.target.value;if(v==="selected"){setOpen(true);onChange({ids,...(arrival&&ids.length?{restricted:value.restricted}: {})});}else{setOpen(false);onChange(v==="auto"?{}:{group:v.slice(6),...(arrival?{restricted:false}:{})});}}}>
 <option value="auto">All compatible gates · automatic</option><option value="selected">Custom gates · select on map{ids.length?" · "+ids.length:""}</option>
 {value.group&&!groups.some(g=>g.name===value.group)&&<option value={"group:"+value.group}>{value.group} (missing)</option>}{groups.map(g=><option key={g.name} value={"group:"+g.name}>{g.name} · {g.standIds.length} stands</option>)}</select></label>
 {arrival&&(ids.length>0||value.group)&&<label className="airport-check"><input type="checkbox" checked={value.restricted===true} disabled={busy} onChange={e=>onChange({...value,restricted:e.target.checked})}/> Only use these arrival gates (no other terminal fallback)</label>}
 {arrival&&(ids.length>0||value.group)&&<small>{value.restricted?"If no selected compatible stand is free and reachable, assignment waits.":"Selected stands are preferred; other compatible stands may be used."}</small>}
 {!arrival&&<small>Preferred for departure planning; an already parked aircraft is not automatically relocated.</small>}
 {ids.length>0&&<small>{ids.length} selected · {ids.slice(0,6).map(id=>byId.get(id)?.label||id).join(", ")}{ids.length>6?"…":""}</small>}
 {!open&&ids.length>0&&<button disabled={busy} onClick={()=>setOpen(true)}>Edit selected gates</button>}
 {open&&<><label>Find gates<input type="search" value={query} disabled={busy} onChange={e=>setQuery(e.target.value)} placeholder="A11, 201A, B…"/></label>
 {loading&&<small>Reading local airport layout…</small>}{error&&<><small role="status">{error}</small><button disabled={busy||loading} onClick={()=>setAttempt(n=>n+1)}>Retry</button></>}
 <div className="flight-gate-actions"><button disabled={busy||!visible.length||new Set([...ids,...visible.map(s=>s.id)]).size>2000} onClick={()=>update([...new Set([...ids,...visible.map(s=>s.id)])])}>{query.trim()?"Add matching ("+visible.length+")":"Select all ("+visible.length+")"}</button><button disabled={busy} onClick={()=>{onChange({});setOpen(false);}}>Use all compatible gates</button></div>
 {data&&stands.length>0&&<FlightGateMap key={airport.id} data={data} airport={airport} stands={stands} selected={ids} query={query} busy={busy} onToggle={id=>{if(ids.includes(id)||ids.length<2000)update(ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);}}/>}
 <details><summary>Gate list</summary><div className="flight-gate-list">{visible.slice(0,100).map(s=><label key={s.id} className="airport-check"><input type="checkbox" checked={ids.includes(s.id)} disabled={busy||!ids.includes(s.id)&&ids.length>=2000} onChange={()=>update(ids.includes(s.id)?ids.filter(id=>id!==s.id):[...ids,s.id])}/>{s.label}</label>)}</div>{visible.length>100&&<small>Showing first 100 · search to narrow the list.</small>}</details>
 {data&&!loading&&ids.filter(id=>!byId.has(id)).map(id=><button key={id} disabled={busy} onClick={()=>update(ids.filter(x=>x!==id))}>Remove unavailable {id}</button>)}
 <button disabled={busy} onClick={()=>setOpen(false)}>Done · {ids.length||"Automatic"}</button></>}
 </div>;
}
