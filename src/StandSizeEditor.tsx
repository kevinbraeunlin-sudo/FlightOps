import React from "react";
import {capacityLabel} from "./standCodes.js";
import {GATE_CODES,gateSearchMatches} from "./gatePickerFilters.js";
export function sizeFilterMatches(s:any,code:string,query:string){
 return (code==="all"||(code==="unknown"?!s.standCode:s.standCode===code))&&gateSearchMatches(s,query);
}
export function StandCodeControls({current,busy,act,airportId}:{current:any;busy:boolean;act:(a:any)=>void;airportId:number}){
 const change=(value:string|null)=>{if(!current||busy)return;act({type:"setStandCode",airportId,featureId:current.id,code:value});};
 return <> <strong>Set manual code</strong><div className="gate-code-buttons stand-size-set" role="group" aria-label={"Set size for "+current.label}>{GATE_CODES.map(c=><button type="button" key={c} disabled={busy} className={current.capacitySource==="manual"&&current.standCode===c?"primary":""} aria-pressed={current.capacitySource==="manual"&&current.standCode===c} onClick={()=>change(c)}> {c} </button>)}</div><button disabled={busy||current.capacitySource!=="manual"} onClick={()=>change(null)}>Restore downloaded / reference code</button>
 {current.maxWingspanM!=null&&<small>Separate published wingspan limit ({current.maxWingspanM} m) remains in force. Changing the code does not erase this limit.</small>}<small>Changes save immediately to this airport. Active operations may restrict editing.</small></>;
}
export default function StandSizeEditor({stands,original,selected,onSelect,code,setCode,query,setQuery,busy,act,airportId}:{stands:any[];original:Map<string,any>;selected:string|null;onSelect:(id:string)=>void;code:string;setCode:(c:string)=>void;query:string;setQuery:(q:string)=>void;busy:boolean;act:(a:any)=>void;airportId:number}){
 const visible=stands.filter(s=>sizeFilterMatches(s,code,query)).sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})),current=stands.find(s=>s.id===selected),base=current&&original.get(current.id);
 return <div className="stand-size-editor">
 <h3>Gate sizes · stand capacity</h3><small>Downloaded and reference capacity is used automatically where available. Tap a physical stand or search its label to correct the local simulation code. This does not grant aircraft-type permissions or create a missing taxi connection.</small>
 <div className="stand-size-stats"><small>{stands.length} stands</small><small>{stands.filter(s=>!s.standCode).length} without code</small><small>{stands.filter(s=>s.capacitySource==="manual").length} manual</small></div>
 <div className="gate-code-buttons" role="group" aria-label="Filter stand sizes">{["all",...GATE_CODES].map(c=><button type="button" key={c} aria-pressed={code===c} className={code===c?"primary":""} onClick={()=>setCode(c)}>{c==="all"?"All":c}</button>)}</div>
 <button aria-pressed={code==="unknown"} className={code==="unknown"?"primary":""} onClick={()=>setCode(code==="unknown"?"all":"unknown")}>Without code / check data</button>
 <label>Find gate<input aria-label="Find stand to classify" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="26, 34A, A11…"/></label>
 {current&&<div className="stand-size-detail"><div className="compact-title"><h3>{current.label}</h3><strong>{current.standCode?"Code "+current.standCode:"No code"}</strong></div><button type="button" onClick={()=>onSelect(current.id)}>Locate selected gate on map ↑</button><small>Effective: {capacityLabel(current)}</small><small>Downloaded / reference: {base?capacityLabel(base):"Unavailable"}</small>{base?.capacityReference&&<small>Source: {base.capacityReference}</small>}<small>{current.position&&current.accessPath?.length?"Mapped lead-in available":"Lead-in missing · not dispatchable"}</small>
 <StandCodeControls current={current} busy={busy} act={act} airportId={airportId}/></div>}
 <div className="compact-title"><strong>{visible.length} matching stands</strong><small>Tap a row or the map</small></div>
 <div className="stand-size-list">{visible.slice(0,120).map(s=><button type="button" key={s.id} aria-pressed={s.id===selected} className={s.id===selected?"primary":""} onClick={()=>onSelect(s.id)}><strong>{s.label}</strong><span>{s.standCode?"Code "+s.standCode:"No code"}</span><small>{s.capacitySource==="manual"?"Manual":s.standCode?"Reference / package":"Unclassified"}</small></button>)}</div>{visible.length>120&&<small>First 120 shown · search to narrow results.</small>}{!visible.length&&<small>No matching positions.</small>}</div>;
}
