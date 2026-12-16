import React,{useEffect,useState} from "react";
import type {Profile} from "./AirlineSetup";
import {airportCode} from "./schedule.js";
import {airportWorkspaceList} from "./airportWorkspace.js";
import {networkStatus,subscribeNetworkStatus} from "./networkInfrastructure.js";
export default function NetworkPage({profile,go,openAirport}:{profile:Profile;go:(id:string)=>void;openAirport:(id:number)=>void}){
 const [,refresh]=useState(0),[query,setQuery]=useState("");
 useEffect(()=>subscribeNetworkStatus(()=>refresh(n=>n+1)),[]);
 const airports=airportWorkspaceList(profile),q=query.trim().toLowerCase(),visible=airports.filter(({airport:a})=>[a.name,a.iata,a.icao,a.ident].join(" ").toLowerCase().includes(q));
 return <><section><div className="compact-title"><h2>Airports · {airports.length}</h2><button onClick={()=>go("Search")}>Find airport</button></div><small>Manage shared gates, runway profiles and taxi preferences at each airport.</small>{(airports.length>4||query)&&<input aria-label="Search network airports" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Airport or city"/>}</section><div className="compact-list">{visible.map(({airport:a,active,homebase})=>{const s=networkStatus(a.id);return <button className="compact-record" key={a.id} aria-label={"Airport details "+airportCode(a)} onClick={()=>openAirport(a.id)}><span className="record-main"><strong>{airportCode(a)}{homebase?" ★":""}</strong><small>{a.name}</small><small>{homebase?"Homebase":active?"Active airport":"Saved / planned airport"}</small></span><span className="record-end"><small>{s?.state??"Data not loaded"}</small>{s?.xp&&<small title={s.xp.reason??""}>{s.xp.status==="staged"?(s.xp.persistent?"X-Plane cached · validation pending":"X-Plane session · validation pending"):s.xp.status==="not-published"?"X-Plane not published":s.xp.status==="downloading"?"X-Plane downloading":"X-Plane "+s.xp.status}</small>}<span aria-hidden="true">›</span></span></button>;})}{!visible.length&&<section>{airports.length?"No matching airports.":"Choose a homebase or open a route."}</section>}</div></>;
}
