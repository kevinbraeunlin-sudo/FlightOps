import React,{useState} from "react";
import {currency} from "./gameConfig.js";
import {MORE_GROUPS,MANAGEMENT_SHORTCUTS,menuMatches} from "./workspaceNavigation.js";
export const MANAGEMENT=[
 {id:"Market",icon:"✈",description:"Browse and purchase aircraft.",version:"0.0.3"},
 {id:"Fleet",icon:"✈",description:"Manage owned aircraft, registration and location.",version:"0.0.3"},
 {id:"Schedule",icon:"▦",description:"Create and edit recurring weekly flights.",version:"0.0.4"},
 {id:"Operations",icon:"◉",description:"Dispatcher, departures, arrivals and aircraft assignment.",version:"0.0.5"},
 {id:"Fly",icon:"▶",description:"Reserve personal flights in Infinite Flight.",version:"0.0.16"},
 {id:"Network",icon:"◎",description:"Active connections and airport infrastructure status.",version:"0.0.4"},
 {id:"Crew",icon:"♟",description:"Crew, duty limits, locations and rotations.",version:"0.0.11"},
 {id:"Maintenance",icon:"⚒",description:"Aircraft condition and technical operations.",version:"0.0.14"},
 {id:"Finance",icon:"$",description:"Financial results, cash and operating costs.",version:"0.0.9"},
 {id:"Service",icon:"☆",description:"Cabin service and airline reputation.",version:"0.0.9"},
 {id:"Statistics",icon:"▥",description:"Airline performance and operating statistics.",version:"Later"}
];
export const SHORTCUTS=[{id:"Map",icon:"◉"},{id:"Fleet",icon:"✈"},{id:"Schedule",icon:"▦"},{id:"Operations",icon:"⌁"},{id:"More",icon:"☰"}];
export const EXTRA=[{id:"Ground Movements",icon:"⇄",description:"Request and track aircraft towing between parking positions."},{id:"Ground operations",icon:"◉",description:"Aircraft-type servicing and turnaround profiles."},{id:"Airport data",icon:"◎",description:"Worldwide airport infrastructure coverage."},{id:"Homebase",icon:"★",description:"Primary hub and airport information."},{id:"Airline",icon:"✈",description:"Airline profile and new game."},{id:"Overview",icon:"▤",description:"Simulation clock and financial overview."},{id:"Developer",icon:"⌘",description:"Simulation clock and event log."},{id:"Settings",icon:"⚙",description:"Time zone, backups and storage."}];
export function MorePage({go}:{go:(id:string)=>void}){
 const pages=[...EXTRA,...MANAGEMENT];
 const render=(id:string)=>{const p=pages.find(x=>x.id===id);if(!p)return null;return <button className="management-link more-menu-link" key={id} onClick={()=>go(id)}><span className="management-icon" aria-hidden="true">{p.icon}</span><span className="more-menu-text"><strong>{p.id}</strong></span><span aria-hidden="true">›</span></button>;};
 return <div className="more-menu"><section><h2>Airline</h2><div className="management-grid">{["Finance","Airline","Homebase"].map(render)}</div></section><section><h2>Operations</h2><div className="management-grid">{["Ground Movements","Ground operations"].map(render)}</div></section><section><h2>Settings</h2><div className="management-grid">{["Settings"].map(render)}</div><details><summary>Developer &amp; data</summary><div className="management-grid">{["Overview","Airport data","Developer"].map(render)}</div></details></section></div>;
}
export function ModulePage({id,go,balance}:{id:string;go:(id:string)=>void;balance?:number|null}){const p=MANAGEMENT.find(m=>m.id===id);if(!p)return null;return <section><p className="eyebrow">MODULE PREVIEW</p><h2>{p.id}</h2><p>{p.description}</p>{id==="Finance"&&balance!==undefined&&<div className="split"><div><small>Current balance</small><strong>{currency(balance)}</strong></div></div>}{id==="Fleet"&&<button onClick={()=>go("Market")}>Browse aircraft catalog →</button>}<p>Not implemented yet · {p.version==="Later"?"Future release":"Planned v"+p.version}</p><button className="primary" onClick={()=>go("More")}>← More</button></section>;}

export function FlightsPage({go}:{go:(id:string)=>void}){return <div className="management-grid">{MANAGEMENT.filter(p=>["Schedule","Network","Operations"].includes(p.id)).map(p=><button key={p.id} className="management-link" onClick={()=>go(p.id)}><span className="management-icon">{p.icon}</span><span><strong>{p.id}</strong><small>{p.description}</small></span><span>›</span></button>)}</div>;}
