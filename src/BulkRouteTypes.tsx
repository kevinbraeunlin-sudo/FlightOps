import React,{useMemo,useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {bulkTypeOptions} from "./bulkRouteTypes.js";
import {shortAirport} from "./routeGroups.js";
export default function BulkRouteTypes({profile,now,busy,act,onBack}:{profile:Profile;now:number;busy:boolean;act:(a:any)=>Promise<boolean>;onBack:()=>void}){
 const models=[...new Set((profile.fleet||[]).map(a=>a.modelId))];
 const [modelId,setModelId]=useState(models[0]||""),[mode,setMode]=useState<"add"|"remove">("add"),[query,setQuery]=useState(""),[selected,setSelected]=useState<string[]>([]),[error,setError]=useState("");
 const minute=Math.floor(now/60000)*60000;
 const options=useMemo(()=>bulkTypeOptions(profile,modelId,minute,mode),[profile,modelId,minute,mode]);
 const visible=options.filter(g=>[shortAirport(g.origin),shortAirport(g.destination),g.origin.name,g.destination.name,g.origin.ident,g.destination.ident,...g.legs.map(r=>r.flightNumber)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 const eligible=visible.filter(g=>g.eligible),chosen=options.filter(g=>g.eligible&&selected.includes(g.key)),legs=chosen.reduce((n,g)=>n+g.missing,0);
 const toggle=(key:string)=>setSelected(old=>old.includes(key)?old.filter(k=>k!==key):[...old,key]);
 return <section className="bulk-route-types"><button disabled={busy} onClick={onBack}>← Routes</button><h2>Bulk aircraft types</h2><small>Change one aircraft type across many routes at once. Both directions and all schedules of a selected route are included. Flight times and existing assignments remain unchanged.</small><div className="rotation-types"><button className={mode==="add"?"primary":""} disabled={busy} onClick={()=>{setMode("add");setSelected([]);setError("");}}>Add type</button><button className={mode==="remove"?"primary":""} disabled={busy} onClick={()=>{setMode("remove");setSelected([]);setError("");}}>Remove type</button></div>
 <label>Aircraft type<select disabled={busy} value={modelId} onChange={e=>{setModelId(e.target.value);setSelected([]);setError("");}}>{models.map(id=><option key={id} value={id}>{getAircraft(id)?.name||id}</option>)}</select></label>
 <input aria-label="Search routes" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Airport, city or flight number"/>
 <div className="bulk-route-actions"><button disabled={busy||!eligible.length} onClick={()=>setSelected(old=>[...new Set([...old,...eligible.map(g=>g.key)])])}>Select all shown</button><button disabled={busy||!selected.length} onClick={()=>setSelected([])}>Clear</button></div>
 <small>{options.filter(g=>g.eligible).length} eligible routes · {chosen.length} selected · {legs} schedules to update</small>
 {options.some(g=>g.rangeUnknown)&&<small>Reference range unavailable for this type. Actual aircraft, airport and gate eligibility still checked by dispatch.</small>}
 <div className="bulk-route-list">{visible.map(g=><label key={g.key} className="bulk-route-option"><input type="checkbox" disabled={busy||!g.eligible} checked={g.eligible&&selected.includes(g.key)} onChange={()=>toggle(g.key)}/><span><strong>{shortAirport(g.origin)} ⇄ {shortAirport(g.destination)}</strong><small>{g.legs.length} schedules · {g.missing===0?(mode==="add"?"Already allowed":"Not allowed"):g.problem||g.missing+" to update"}</small></span></label>)}</div>
 {!visible.length&&<small>No matching routes.</small>}{error&&<p role="alert" className="error">{error}</p>}
 <button className="primary" disabled={busy||!chosen.length} onClick={async()=>{setError("");if(await act({type:"addTypeToRoutes",modelId,mode,routeKeys:chosen.map(g=>g.key)}))onBack();else setError("Routes not updated. Check the message above.");}}>{mode==="add"?"Add to":"Remove from"} {chosen.length} routes · {legs} schedules</button></section>;
}
