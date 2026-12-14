import React,{useMemo,useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {aircraftCode} from "./standCodes.js";
import {aircraftSeatCapacity} from "./passengerDemand.js";
import {fleetRows,summarizeFleet} from "./fleetPresentation.js";
import {LiveryPreview} from "./LiveryPreview";
import {RotationPanel} from "./OperationsToday";
import AircraftDutyBoard from "./AircraftDutyBoard";
import {dutyRange} from "./dutyBoard.js";
import {blockTimePrediction} from "./schedule.js";
const km=(nm:number)=>Math.round(nm*1.852).toLocaleString("en-US");
const cabin=(a:any)=>{const s=aircraftSeatCapacity(a);return [["Y",s.economy],["W",s.premium],["J",s.business],["F",s.first]].filter(([,n])=>Number(n)>0).map(([k,n])=>k+String(n)).join(" / ")||"No passenger seats";};
export function FlightAircraftCalendar({profile,view,forecast,now,aircraftId}:{profile:Profile;view:any;forecast:any[];now:number;aircraftId:number}){
 const range=dutyRange(now,true);
 const intervals=useMemo(()=>!view?.poe?[]:(view.flights||[]).filter(f=>f.aircraftId===aircraftId&&f.origin&&f.destination&&!["Ground issue","No aircraft","Cancelled"].includes(f.status)).flatMap(f=>{
  const recorded=Number.isFinite(f.departure)&&Number.isFinite(f.arrival)&&f.arrival>f.departure;
  const start=f.departure??f.scheduled,end=f.arrival??f.scheduledArrival??(start+(blockTimePrediction(f.origin,f.destination,[f.modelId],profile.blockHistory||[]).minutes||0)*60000);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=range.start||start>=range.end)return [];
  return [{id:f.routeId+":"+f.scheduled,kind:"flight",source:recorded?"record":"forecast",start,end,label:(f.origin.iata||f.origin.ident)+"–"+(f.destination.iata||f.destination.ident),flight:f}];
 }).sort((a,b)=>a.start-b.start),[view,aircraftId,range.start,profile.blockHistory]);
 if(view?.poe)return <><h3>Aircraft week · UTC</h3><AircraftDutyBoard key={aircraftId} profile={profile} aircraftId={aircraftId} range={range} intervals={intervals} now={now} asOf={view.at} available={view.active} truncated={!view.active||view.rewound||view.catchingUp||!(view.plannedUntil>=range.end)} week/><small>POE flight intervals only; estimated times for incomplete flights. Ground service and unassigned future flights are not reserved on this calendar.</small></>;
 return <RotationPanel key={aircraftId} profile={profile} view={view} forecast={forecast} aircraftId={aircraftId} now={now}/>;
}
export default function FlightAircraftPicker({profile,view,forecast,now,modelIds,distance,busy,onChange,onCalendar}:{profile:Profile;view:any;forecast:any[];now:number;modelIds:string[];distance:number|null;busy:boolean;onChange:(ids:string[])=>void;onCalendar:(id:number)=>void}){
 const [query,setQuery]=useState(""),[expanded,setExpanded]=useState<string[]>([]),[sort,setSort]=useState("name");
 const groups=useMemo(()=>summarizeFleet(fleetRows(profile,view,forecast,now,{poe:!!view?.poe})),[profile,view,forecast,now]);
 const q=query.trim().toLowerCase(),visible=groups.filter(g=>[g.model?.name,g.model?.icao,...g.rows.map(r=>r.aircraft.registration)].join(" ").toLowerCase().includes(q)).sort((a,b)=>sort==="range"?(b.model?.rangeNm??0)-(a.model?.rangeNm??0):sort==="fleet"?b.rows.length-a.rows.length:0);
 const suitable=groups.filter(g=>distance==null||g.model?.rangeNm==null||g.model.rangeNm>=distance).map(g=>g.id);
 const toggle=(id:string)=>onChange(modelIds.includes(id)?modelIds.filter(x=>x!==id):[...modelIds,id]);
 return <div className="flight-aircraft-picker"><div className="compact-title"><strong>Choose aircraft</strong><small>{modelIds.length} types selected</small></div>
 <small>Dynamic dispatch · choose permitted aircraft types. Individual registrations below show the actual fleet; viewing their calendar does not reserve them.</small>
 {distance!=null&&<div className="homebase-summary"><strong>Required distance · {km(distance)} km</strong><small>Published range is a planning reference, not a payload, runway or gate clearance.</small></div>}
 <input type="search" aria-label="Search aircraft for flight" placeholder="Aircraft type or registration" value={query} onChange={e=>setQuery(e.target.value)}/>
 <div className="split"><button disabled={busy} onClick={()=>onChange(suitable)}>Select suitable types</button><button disabled={busy} onClick={()=>onChange([])}>Clear</button></div>
 <label>Sort aircraft<select value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Aircraft type</option><option value="range">Range</option><option value="fleet">Fleet count</option></select></label>
 {!visible.length&&<small>{groups.length?"No matching aircraft.":"No aircraft owned. Acquire aircraft before activating flights."}</small>}
 {visible.map(g=>{const m=g.model,a=g.rows[0].aircraft,selected=modelIds.includes(g.id),short=distance!=null&&m?.rangeNm!=null&&m.rangeNm<distance,show=expanded.includes(g.id)||!!q;return <div key={g.id} className={"flight-aircraft-card"+(selected?" selected":"")}>
 <div className="flight-aircraft-card-top"><LiveryPreview small model={m} livery={m?.liveries.find(l=>l.id===a.liveryId)}/><div><strong>{m?.name||g.id}</strong><small>{m?.icao||g.id} · Code {aircraftCode(m?.wingspanM)||"?"} · {g.rows.length} owned</small><small>{m?.rangeNm!=null?km(m.rangeNm)+" km range":"Range unverified"}</small></div><button className={selected?"primary":""} aria-pressed={selected} disabled={busy} onClick={()=>toggle(g.id)}>{selected?"Selected":"Select type"}</button></div>
 {short&&<small className="ops-warn">Below route distance · review range before activating</small>}
 <button aria-expanded={show} onClick={()=>setExpanded(old=>old.includes(g.id)?old.filter(x=>x!==g.id):[...old,g.id])}>{show?"Hide aircraft":"View "+g.rows.length+" aircraft & calendars"}</button>
 {show&&g.rows.map(r=><div key={r.aircraft.id} className="flight-aircraft-tail"><div><strong>{r.aircraft.registration}</strong><small>{cabin(r.aircraft)} · {r.location}</small><small>{r.status}{r.next?" · next "+new Date(r.next.time).toISOString().slice(11,16)+" UTC":""}</small></div><button onClick={()=>onCalendar(r.aircraft.id)}>Calendar →</button></div>)}
 </div>;})}
 {modelIds.filter(id=>!groups.some(g=>g.id===id)).map(id=><button key={id} disabled={busy} onClick={()=>toggle(id)}>Remove unavailable {id}</button>)}
 </div>;
}
