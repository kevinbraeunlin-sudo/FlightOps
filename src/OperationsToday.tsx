import React,{useMemo,useState} from "react";
import {dailyOperations,aircraftRotation,localDay} from "./operationsOverview.js";
import {departuresBetween} from "./dispatcher.js";
import {getAirline} from "./airlines.js";
import {getAircraft} from "./aircraft.js";
import {formatZone} from "./timezone.js";
import type {Profile} from "./AirlineSetup";
const code=(a:any)=>a?.iata||a?.icao||a?.ident||"—";
const hm=(n:number,z:string)=>formatZone(n,z,"time").slice(0,5);
const issue=(s:string)=>["Unassigned","No aircraft","Delayed","Predicted delay"].includes(s);
const label=(s:string)=>s==="Unassigned"?"No aircraft":s;
function runwayInfo(r:any){if(!r)return "Runway geometry unavailable · direct fallback";const w=r.wind;if(!w)return "RWY "+r.ident+" · no fresh METAR";const head=r.headwindKt;return "RWY "+r.ident+" · "+(w.direction===null?"VRB "+Math.round(w.speedKt)+" kt":w.speedKt===0?"Calm":Math.round(Math.abs(head))+" kt "+(head>=0?"HW":"TW")+" · "+Math.round(Math.abs(r.crosswindKt))+" kt XW")+" · "+new Date(w.observedAt).toISOString().slice(11,16)+"Z";}
function FlightRow({f,profile,zone,showDate=false}:{f:any;profile:Profile;zone:string;showDate?:boolean}){
 const prefix=getAirline(profile.airlineIcao)?.iata||profile.airlineIcao,a=profile.fleet?.find(a=>a.id===f.aircraftId),delay=Math.round((f.departure-f.scheduled)/60000),status=label(f.status),end=f.arrival!=null&&f.aircraftId!==null?hm(f.arrival,zone)+(localDay(f.arrival,zone)!==localDay(f.departure,zone)?" +day":""):"—";
 return <div className="ops-flight"><div className="ops-flight-time"><strong>{hm(f.scheduled,zone)}</strong><small>{prefix}{f.number}</small>{(showDate||f.today===false)&&<small>{formatZone(f.scheduled,zone,"date")}</small>}{delay>0&&<small className="ops-warn">+{delay}m</small>}</div><div className="ops-flight-main"><strong>{code(f.origin)} → {code(f.destination)}</strong><small>{a?a.registration+" · "+(getAircraft(a.modelId)?.icao||""):"—"}{f.arrival!=null&&f.aircraftId!==null?" · "+hm(f.departure,zone)+"–"+end:""}</small>{f.runwayPlan&&<small>{f.runwayPlan.departureLocked?"DEP "+runwayInfo(f.runwayPlan.departure):"DEP pending"} · {f.runwayPlan.arrivalLocked?"ARR "+runwayInfo(f.runwayPlan.arrival):"ARR pending"}</small>}{f.reason&&<small className="ops-warn">{f.reason}</small>}</div><div className={"ops-flight-status "+(issue(f.status)?"ops-warn":f.status==="En route"||f.status==="Arrived"?"ops-ok":"")}>{status}{f.source==="forecast"&&<small>Estimate</small>}{f.today===false&&<small>Previous day</small>}</div></div>;
}
export default function OperationsToday({profile,view,forecast,now,paused,go,create}:{profile:Profile;view:any;forecast:any[];now:number;paused:boolean;go:(s:string)=>void;create:()=>void}){
 const [filter,setFilter]=useState("all"),minute=Math.floor(now/60000)*60000;
 const planned=useMemo(()=>departuresBetween(profile.routes,minute-26*3600000,minute+26*3600000),[profile.routes,minute]);
 const d=dailyOperations(profile,view,forecast,now,planned),counts=d.counts;
 const rows=d.rows.filter(f=>filter==="all"||filter==="issues"&&issue(f.status)||filter==="active"&&f.source==="record"&&["En route","Delayed"].includes(f.status)||filter==="upcoming"&&f.scheduled>now);
 const next=d.rows.find(f=>f.scheduled>now);
 return <><section className="ops-summary">
 {view?.rewound&&<div className="error" role="alert">Simulation clock is before the saved operations time. Flights are frozen. <button onClick={()=>go("Developer")}>Clock controls</button><button onClick={()=>go("Settings")}>Reset operations</button></div>}
 {view?.catchingUp&&<p role="status" className="hint">Updating elapsed simulation days…</p>}
 {d.issues.length>0&&<div className="ops-alert" role="alert"><strong>{d.issues.length} flight{d.issues.length===1?"":"s"} need attention</strong><small>Aircraft availability or predicted delay.</small><button onClick={()=>setFilter(filter==="issues"?"all":"issues")}>{filter==="issues"?"Show all":"View issues"}</button></div>}
 <div className="compact-title"><strong>{formatZone(now,d.zone,"date")}</strong><small>{hm(now,d.zone)} · {paused?"Paused":view?.active?"Automatic":"Setup"}</small></div><small>{code(profile.homebase)} local time · {d.zone}</small>
 <div className="ops-kpis">{[[counts.today,"Flights today"],[counts.enroute,"En route"],[counts.ready,"Ready"],[counts.turnaround,"Turnaround"]].map(([n,l])=><div key={l}><strong>{n}</strong><small>{l}</small></div>)}</div>
 {!profile.fleet?.length?<button className="primary" onClick={()=>go("Market")}>+ Acquire first aircraft</button>:!profile.routes?.some(r=>r.enabled)?<button className="primary" onClick={create}>+ Create active flight schedule</button>:!view?.active?<small>Operations start automatically with an aircraft and an active schedule.</small>:next?<small>Next departure: {hm(next.scheduled,d.zone)} · {code(next.origin)} → {code(next.destination)}</small>:<small>No more scheduled departures today.</small>}
 </section><div className="ops-filters" aria-label="Filter flights">{[["all","All"],["upcoming","Upcoming"],["active","Active"],["issues","Issues"]].map(([id,l])=><button key={id} aria-pressed={filter===id} className={filter===id?"primary":""} onClick={()=>setFilter(id)}>{l}</button>)}</div>
 <section className="ops-board">{rows.length?rows.map(f=><FlightRow key={f.routeId+":"+f.scheduled} f={f} profile={profile} zone={d.zone}/>):<p>{filter==="all"?"No scheduled flights today.":"No flights in this filter."}</p>}</section>
 <details className="advanced-menu"><summary>About automatic operations</summary><p>Future assignments are estimates. Flights before operations started or outside retained history are not recorded. No manual start is needed. Flight times use the homebase time zone. Positions are simulated, not live Infinite Flight tracking. METAR: <a href="https://datamask.org" target="_blank" rel="noreferrer">Datamask Aviation</a> · NOAA NWS (current real-world reports, not historical simulation weather). Runway selection and timing are simplified; not for real navigation.</p></details></>;
}
export function RotationPanel({profile,view,forecast,aircraftId,now}:{profile:Profile;view:any;forecast:any[];aircraftId:number;now:number}){
 const [past,setPast]=useState(false),zone=profile.homebase?.zone||"UTC",rows=aircraftRotation(view,forecast,aircraftId,now).filter(f=>past?f.source==="record":f.source==="forecast"||f.status==="En route"||f.status==="Delayed");
 return <section className="ops-board"><div className="compact-title"><h3>Aircraft rotation</h3><small>{code(profile.homebase)} time</small></div><div className="ops-filters"><button className={!past?"primary":""} onClick={()=>setPast(false)}>Next 24h</button><button className={past?"primary":""} onClick={()=>setPast(true)}>History</button></div>{rows.length?rows.slice(past?-100:0).map(f=><FlightRow key={f.routeId+":"+f.scheduled} f={f} profile={profile} zone={zone} showDate/>):<p>{past?"No recorded flights.":"No upcoming assignments."}</p>}<small>Future assignments are estimates, not reservations.</small></section>;
}
