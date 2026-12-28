import React,{useEffect,useMemo,useRef,useState} from "react";
import {AIRCRAFT} from "./aircraft.js";
import {airportPreference} from "./airportPreferences.js";
import {standTypeCompatibility} from "./gatePlanning.js";
import {configurationRunwayEnds} from "./airportOperatingProfiles.js";
import {airportDetailsAsync} from "./airportClient.js";
import {REVIEW_COLORS,REVIEW_LAYERS} from "./airportReview.js";
import {requestSimulation} from "./simulationClient.js";

export default function AirportReviewPanel({airport,data,profile,stands,entries,review,setReview,result,setResult,onFocus}:any){
 const [catalog,setCatalog]=useState<any[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[running,setRunning]=useState(false),[query,setQuery]=useState("");
 const seq=useRef(0);
 useEffect(()=>{let alive=true;setLoading(true);airportDetailsAsync(airport.id).then(d=>{if(alive){setCatalog(d?.runways||[]);setLoading(false);}}).catch(e=>{if(alive){setError(String(e));setLoading(false);}});return()=>{alive=false;seq.current++;};},[airport.id]);
 // Compare configuration content, not checkpoint object identity: ordinary POE sync must not invalidate a read-only test.
 const configurationKey=JSON.stringify([airportPreference(profile,airport.id),profile.homebase?.id,profile.routes?.filter(r=>r.origin.id===airport.id||r.destination.id===airport.id),stands.find(s=>s.id===review.standId)]);
 useEffect(()=>{seq.current++;setResult(null);setError("");setRunning(false);},[data,configurationKey,review.modelId,review.flow,review.direction,review.runwayEnd,review.standId,review.routeId,review.stopFraction]);
 const p=airportPreference(profile,airport.id),flows=[...new Set([...(p.operatingConfigurations||[]).map(c=>c.flow),...(p.operatingRules||[]).map(c=>c.flow)])].sort();
 const list=useMemo(()=>stands.filter(s=>String(s.label).toLowerCase().includes(query.toLowerCase())||s.id===review.standId).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})),[stands,query,review.standId]);
 const stand=stands.find(s=>s.id===review.standId),compat=stand&&review.modelId?standTypeCompatibility(profile,airport.id,review.modelId,stand):null;
 const routes=(profile.routes||[]).filter(r=>(review.direction==="arrival"?r.destination.id:r.origin.id)===airport.id);
 const patch=(x:any)=>setReview((r:any)=>({...r,...x}));
 const enabled=review.enabled,selected=entries.find(e=>e.id===review.selected);
 async function calculate(){
  const token=++seq.current;setRunning(true);setError("");setResult(null);
  try{
   const next=await requestSimulation({type:"airport-review",request:{profile,airport,stand,modelId:review.modelId,direction:review.direction,flow:review.flow,runwayEnd:review.runwayEnd,routeId:review.routeId?Number(review.routeId):null,stopFraction:review.stopFraction,runways:catalog,at:Date.now()}},{ground:{[airport.id]:data}},{key:"airport-review",priority:20});
   if(token===seq.current){setResult(next);setReview((r:any)=>({...r,enabled:[...new Set([...r.enabled,"test"])]}));}
  }catch(e){if(token===seq.current)setError(e instanceof Error?e.message:String(e));}finally{if(token===seq.current)setRunning(false);}
 }
 return <div className="homebase-summary"><h3>Review &amp; preview</h3><small>Saved airport settings · read-only. Tap a stand on the map or select it below.</small>
 <details open><summary>Map overlays</summary><div className="infra-layers">{REVIEW_LAYERS.map(([id,label])=><label key={id}><input type="checkbox" checked={enabled.includes(id)} onChange={e=>patch({enabled:e.target.checked?[...enabled,id]:enabled.filter(k=>k!==id)})}/><i className="infra-swatch" style={{background:REVIEW_COLORS[id]}}/>{label}</label>)}</div>
 <label>Inspect one saved profile<select value={selected?.id||""} onChange={e=>{const item=entries.find(x=>x.id===e.target.value);patch({selected:e.target.value,enabled:item?[...new Set([...enabled,item.layer])]:enabled});}}><option value="">All enabled overlays</option>{entries.map(e=><option key={e.id} value={e.id}>{REVIEW_LAYERS.find(x=>x[0]===e.layer)?.[1]} · {e.label}</option>)}</select></label>
 {selected&&<small>{selected.label} · {selected.standIds.length} explicit stands · {selected.wayIds.length} preferred ways · {selected.nodePaths.length} programmed paths{selected.runwayEnds.length?" · RWY "+selected.runwayEnds.join(", "):""}</small>}
 <small>Automatic routing is the default: POE estimates travel time using aircraft-specific turning and mapped crossings. Saved taxiway selections are optional preferences, not clearance. Mandatory airport restrictions take precedence.</small></details>
 <details open><summary>Aircraft / taxi route preview</summary><label>Aircraft type<select value={review.modelId} onChange={e=>patch({modelId:e.target.value,selected:""})}><option value="">Choose any model</option>{AIRCRAFT.map(a=><option key={a.id} value={a.id}>{a.name} · {a.icao}</option>)}</select></label>
 <div className="split">{[["departure","Taxi-out"],["arrival","Taxi-in"]].map(([id,label])=><button key={id} className={review.direction===id?"primary":""} onClick={()=>patch({direction:id,routeId:""})}>{label}</button>)}</div>
 <label>Operating configuration<select value={review.flow} onChange={e=>patch({flow:e.target.value,selected:""})}><option value="">Automatic · no wind</option>{flows.map(f=><option key={f} value={f}>{p.operatingConfigurations?.find(c=>c.flow===f)?.name||f} · {f}</option>)}</select></label>
 <label>Runway end<select value={review.runwayEnd} disabled={loading} onChange={e=>patch({runwayEnd:e.target.value})}><option value="">{loading?"Loading runways…":"Choose runway"}</option>{configurationRunwayEnds(catalog).map(end=><option key={end}>{end}</option>)}</select></label>
 <label>Flight scope<select value={review.routeId} onChange={e=>patch({routeId:e.target.value})}><option value="">Airport-wide preview</option>{routes.map(r=><option key={r.id} value={r.id}>{r.flightNumber} · {r.origin.iata||r.origin.ident}–{r.destination.iata||r.destination.ident}</option>)}</select></label>
 <label>Find stand<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <label>Parking stand<select value={review.standId} onChange={e=>{patch({standId:e.target.value});onFocus(e.target.value);}}><option value="">Choose / tap on map</option>{list.map(s=><option key={s.id} value={s.id}>{s.label} · {s.standCode||"?"}{s.position?"":" · unmapped"}</option>)}</select></label>
 {compat&&<small>{compat.ok?compat.reason:"Incompatible · "+compat.reason}</small>}
 {review.direction==="arrival"&&<label>Stopped aircraft position · {Math.round(review.stopFraction*100)}% of runway<input type="range" min="10" max="90" step="5" value={review.stopFraction*100} onChange={e=>patch({stopFraction:Number(e.target.value)/100})}/></label>}
 <button className="primary" disabled={running||loading||!review.modelId||!review.runwayEnd||!stand?.position||!compat?.ok} onClick={calculate}>{running?"Calculating…":"Preview POE taxi route"}</button>
 {error&&<p className="error" role="alert">{error}</p>}
 {result&&<div role="status"><strong>RWY {result.runwayEnd} · {Math.round(result.distanceM)} m</strong><small>{result.info?.status==="automatic"?"Automatic · time-aware":result.info?.status||"Computed"}{result.info?.preferenceName?" · "+result.info.preferenceName:""}{result.exitRef?" · Exit "+result.exitRef:""}</small><small>{result.scenario}</small><small>White: computed taxi path · Orange: pushback / exit</small></div>}
 <small>No aircraft purchase, stand reservation or save changes. Live traffic, ATC and landing dynamics may change the actual route.</small></details></div>;
}
