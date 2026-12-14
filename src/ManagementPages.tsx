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
 const [query,setQuery]=useState(""),[showPlanned,setShowPlanned]=useState(false);
 const pages=[...EXTRA,...MANAGEMENT],searching=!!query.trim();
 const render=(id:string)=>{const p=pages.find(x=>x.id===id);if(!p||!menuMatches(p,query))return null;return <button className="management-link more-menu-link" key={id} onClick={()=>go(id)}><span className="management-icon" aria-hidden="true">{p.icon}</span><span className="more-menu-text"><strong>{p.id}</strong><small>{p.description}</small></span><span aria-hidden="true">›</span></button>;};
 const groups=MORE_GROUPS.filter(g=>g.title!=="Planned modules").map(g=>({...g,ids:g.ids.filter(id=>pages.some(p=>p.id===id&&menuMatches(p,query)))})).filter(g=>g.ids.length);
 const shortcuts=MANAGEMENT_SHORTCUTS.filter(p=>menuMatches(p,query));
 const planned=MORE_GROUPS.find(g=>g.title==="Planned modules")?.ids??[];
 return <div className="more-menu"><section className="management-menu-top"><h2>Manage airline</h2><input aria-label="Search management menu" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find settings, finance, airports…"/>{searching&&<button onClick={()=>setQuery("")}>Clear search</button>}{shortcuts.length>0&&<div className="management-shortcuts">{shortcuts.map(p=><button key={p.id} onClick={()=>go(p.id)}><span aria-hidden="true">{p.icon}</span><strong>{p.label}</strong><small>{p.description}</small></button>)}</div>}</section>{groups.map(g=>g.collapsed&&!searching?<details className="advanced-menu" key={g.title}><summary>{g.title}</summary><div className="management-grid">{g.ids.map(render)}</div></details>:<section key={g.title}><h2>{g.title}</h2><div className="management-grid">{g.ids.map(render)}</div></section>)}{searching&&!groups.length&&!shortcuts.length&&<section>No matching management tools.</section>}{!searching&&<details className="advanced-menu planned-module-menu" open={showPlanned} onToggle={e=>setShowPlanned(e.currentTarget.open)}><summary>Coming later</summary><small>These features are not available yet.</small><div className="management-grid">{planned.map(id=>{const p=pages.find(x=>x.id===id);return p?<div className="planned-module-row" key={id}><strong>{p.id}</strong><small>{p.description}</small></div>:null;})}</div></details>}</div>;
}
export function ModulePage({id,go,balance}:{id:string;go:(id:string)=>void;balance?:number|null}){const p=MANAGEMENT.find(m=>m.id===id);if(!p)return null;return <section><p className="eyebrow">MODULE PREVIEW</p><h2>{p.id}</h2><p>{p.description}</p>{id==="Finance"&&balance!==undefined&&<div className="split"><div><small>Current balance</small><strong>{currency(balance)}</strong></div></div>}{id==="Fleet"&&<button onClick={()=>go("Market")}>Browse aircraft catalog →</button>}<p>Not implemented yet · {p.version==="Later"?"Future release":"Planned v"+p.version}</p><button className="primary" onClick={()=>go("More")}>← More</button></section>;}

export function FlightsPage({go}:{go:(id:string)=>void}){return <div className="management-grid">{MANAGEMENT.filter(p=>["Schedule","Network","Operations"].includes(p.id)).map(p=><button key={p.id} className="management-link" onClick={()=>go(p.id)}><span className="management-icon">{p.icon}</span><span><strong>{p.id}</strong><small>{p.description}</small></span><span>›</span></button>)}</div>;}
