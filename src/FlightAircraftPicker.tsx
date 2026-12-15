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
export default function FlightAircraftPicker({profile,view,forecast,now,modelIds,distance,busy,onChange}:{profile:Profile;view:any;forecast:any[];now:number;modelIds:string[];distance:number|null;busy:boolean;onChange:(ids:string[])=>void;onCalendar:(id:number)=>void}){
 const groups=useMemo(()=>summarizeFleet(fleetRows(profile,view,forecast,now,{poe:!!view?.poe})),[profile,view,forecast,now]);
 const suitable=groups.filter(g=>distance==null||g.model?.rangeNm==null||g.model.rangeNm>=distance).map(g=>g.id);
 const toggle=(id:string)=>onChange(modelIds.includes(id)?modelIds.filter(x=>x!==id):[...modelIds,id]);
 return <div className="flight-aircraft-picker"><small>Choose the aircraft types that may fly this route. Dispatch assigns individual aircraft automatically.</small>
 {distance!=null&&<small>Route distance · {km(distance)} km</small>}
 {!groups.length&&<p>No aircraft owned. Acquire aircraft in Fleet first.</p>}
 {groups.map(g=>{const m=g.model,layouts=[...new Set(g.rows.map(r=>cabin(r.aircraft)))],selected=modelIds.includes(g.id),short=distance!=null&&m?.rangeNm!=null&&m.rangeNm<distance;return <button type="button" key={g.id} className={"flight-aircraft-card "+(selected?"selected primary":"")} aria-pressed={selected} disabled={busy||short&&!selected} onClick={()=>toggle(g.id)}><div className="compact-title"><strong>{m?.name||g.id}</strong><span>{selected?"✓":"+"}</span></div><small>{g.rows.length} owned · {m?.rangeNm!=null?km(m.rangeNm)+" km range":"Range unverified"}{short?" · insufficient range":""}</small><small>{layouts.length===1?layouts[0]:layouts.length+" different cabin configurations"}</small></button>;})}
 {modelIds.filter(id=>!groups.some(g=>g.id===id)).map(id=><button key={id} disabled={busy} onClick={()=>toggle(id)}>Remove unavailable {id}</button>)}
 {groups.length>1&&<details><summary>Selection tools</summary><button disabled={busy} onClick={()=>onChange(suitable)}>Select suitable types</button><button disabled={busy} onClick={()=>onChange([])}>Clear selection</button></details>}
 </div>;
}
