import React,{useState} from "react";
import {TEST_AIRPORTS} from "./osmMap.js";
import {currency} from "./gameConfig.js";
export const MANAGEMENT=[
 {id:"Market",icon:"✈",description:"Buy or lease aircraft.",version:"0.0.3"},
 {id:"Fleet",icon:"✈",description:"Aircraft, leasing and the aircraft market.",version:"0.0.3"},
 {id:"Schedule",icon:"▦",description:"Weekly flight schedules and rotations.",version:"0.0.4"},
 {id:"Operations",icon:"◉",description:"Dispatcher, departures, arrivals and aircraft assignment.",version:"0.0.5"},
 {id:"Fly",icon:"▶",description:"Reserve personal flights in Infinite Flight.",version:"0.0.16"},
 {id:"Network",icon:"◎",description:"Routes, airports and passenger demand.",version:"0.0.8"},
 {id:"Crew",icon:"♟",description:"Crew, duty limits, locations and rotations.",version:"0.0.11"},
 {id:"Maintenance",icon:"⚒",description:"Aircraft condition and technical operations.",version:"0.0.14"},
 {id:"Finance",icon:"$",description:"Financial results, cash and operating costs.",version:"0.0.9"},
 {id:"Service",icon:"☆",description:"Cabin service and airline reputation.",version:"0.0.9"},
 {id:"Statistics",icon:"▥",description:"Airline performance and operating statistics.",version:"Later"}
];
export const SHORTCUTS=[{id:"Map",icon:"◉"},{id:"Fleet",icon:"✈"},{id:"Schedule",icon:"▦"},{id:"Operations",icon:"⌁"},{id:"More",icon:"☰"}];
export const EXTRA=[{id:"Airline",icon:"✈",description:"Airline profile and new game."},{id:"Overview",icon:"▤",description:"Simulation clock and financial overview."},{id:"Developer",icon:"⌘",description:"Simulation clock and event log."},{id:"Settings",icon:"⚙",description:"Time zone, backups and storage."}];
export function MorePage({go}:{go:(id:string)=>void}){return <div className="management-grid">{[...MANAGEMENT,...EXTRA].map(p=><button className="management-link" key={p.id} onClick={()=>go(p.id)}><span className="management-icon">{p.icon}</span><span><strong>{p.id}</strong><small>{p.description}</small></span><span aria-hidden="true">›</span></button>)}</div>;}
export function ModulePage({id,go,balance}:{id:string;go:(id:string)=>void;balance?:number|null}){const p=MANAGEMENT.find(m=>m.id===id);if(!p)return null;return <section><p className="eyebrow">MODULE PREVIEW</p><h2>{p.id}</h2><p>{p.description}</p>{id==="Finance"&&balance!==undefined&&<div className="split"><div><small>Current balance</small><strong>{currency(balance)}</strong></div></div>}<p>Not implemented yet · {p.version==="Later"?"Future release":"Planned v"+p.version}</p><button className="primary" onClick={()=>go("Map")}>← Back to map</button></section>;}

export function SearchPage({jump}:{jump:(icao:string)=>void}){const [q,setQ]=useState("");const airports=TEST_AIRPORTS.filter(a=>(a.icao+" "+a.name).toLowerCase().includes(q.trim().toLowerCase()));return <section><h2>Search airports</h2><p>Three test locations are available. The worldwide database and aircraft search follow in later versions.</p><label>ICAO or airport name<input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="EDDF, EDDM, MMMX…"/></label><div className="management-grid">{airports.map(a=><button key={a.icao} className="management-link" onClick={()=>jump(a.icao)}><span className="management-icon">◎</span><span><strong>{a.icao}</strong><small>{a.name}</small></span><span>›</span></button>)}</div>{!airports.length&&<p>No test airports found.</p>}</section>;}
export function FlightsPage({go}:{go:(id:string)=>void}){return <div className="management-grid">{MANAGEMENT.filter(p=>["Schedule","Network","Operations"].includes(p.id)).map(p=><button key={p.id} className="management-link" onClick={()=>go(p.id)}><span className="management-icon">{p.icon}</span><span><strong>{p.id}</strong><small>{p.description}</small></span><span>›</span></button>)}</div>;}
