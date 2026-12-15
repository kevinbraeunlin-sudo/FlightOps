import React,{useState} from "react";
import {shortAirport} from "./routeGroups.js";
import {sortRouteOverview} from "./routeOverview.js";
import {FARE_CLASSES} from "./ticketFares.js";
import {currency} from "./gameConfig.js";
const names=["Economy","Premium Economy","Business","First"];
const number=(n:number)=>n.toLocaleString("en-US");
const period=(r:any)=>new Date(r.start).toISOString().slice(0,10)+" – "+new Date(r.end-86400000).toISOString().slice(0,10)+" UTC";
const directionLabel=(r:any,reverse:boolean)=>shortAirport(reverse?r.destination:r.origin)+" → "+shortAirport(reverse?r.origin:r.destination);
export function RouteDemandDetail({row}:{row:any}){
 const [reverse,setReverse]=useState(false),d=reverse?row.inbound:row.outbound;
 const pct=d.capacity?Math.round(d.bookings/d.capacity*100)+"%":"—";
 return <div className="route-detail-demand">
  <div className="route-direction-control"><button aria-pressed={!reverse} className={!reverse?"primary":""} onClick={()=>setReverse(false)}>{directionLabel(row,false)}</button><button aria-pressed={reverse} className={reverse?"primary":""} onClick={()=>setReverse(true)}>{directionLabel(row,true)}</button></div>
  <div className="demand-headline"><div><small>Weekly market demand</small><strong>{number(d.marketTotal)}</strong></div><div><small>{d.departures?"Expected passengers":"Flight schedule"}</small><strong>{d.departures?number(d.bookings)+" / "+number(d.capacity):"None"}</strong></div></div>
  {d.departures>0&&<><div className="route-demand-track" aria-hidden="true"><span style={{width:(d.capacity?Math.min(100,d.bookings/d.capacity*100):0)+"%"}}/></div>
  <div className="compact-title"><small>Load factor · {pct}</small><strong className={d.net<0?"route-result-negative":"route-result-positive"}>{d.unassigned?"Partial: ":""}{currency(d.net)}/wk forecast</strong></div></>}
  <details><summary>Demand by cabin &amp; details</summary><small>{period(row)} · Forecast</small>{FARE_CLASSES.map((k,i)=><div className="demand-cabin-row" key={k}><div className="compact-title"><strong>{names[i]}</strong><strong>{number(d.market[k])}</strong></div><small>{d.departures?`${number(d.requested[k])} airline interest · ${number(d.booked[k])} expected passengers · ${number(d.seats[k])} seats`:"Market demand estimate"}</small></div>)}<div className="compact-title"><span>Market not captured</span><strong>{number(d.remaining)}</strong></div>{d.unassigned>0&&<small>{d.unassigned} flights without a usable aircraft omitted from the result.</small>}<small>Market demand is a reference estimate. Airline interest responds to prices; actual revenue settles after arrival.</small></details>
 </div>;
}
export default function RouteOverview({rows,search,setSearch,onSelect,onCreate,onNetwork,onBulk,busy,networkCheck}:{networkCheck?:React.ReactNode;rows:any[];search:string;setSearch:(s:string)=>void;onSelect:(key:string)=>void;onCreate:()=>void;onNetwork:()=>void;onBulk?:()=>void;busy:boolean}){
 const [sort,setSort]=useState("route");
 const query=search.trim().toLowerCase();
 const filtered=sortRouteOverview(rows.filter(r=>[r.origin.name,r.destination.name,r.origin.iata,r.destination.iata,r.origin.icao,r.destination.icao,...r.legs.map((l:any)=>l.flightNumber)].join(" ").toLowerCase().includes(query)),sort);
 return <><section className="routes-overview"><div className="compact-title"><h2>Routes · {rows.length}</h2><button className="primary" disabled={busy} onClick={onCreate}>+ New route</button></div>{(rows.length>4||search)&&<input type="search" aria-label="Search routes" placeholder="City, IATA or ICAO" value={search} onChange={e=>setSearch(e.target.value)}/>}<details className="advanced-menu"><summary>More route tools</summary><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="route">Route</option><option value="frequency">Weekly flights</option><option value="distance">Distance</option><option value="net">Operating result</option></select></label><button onClick={onNetwork}>Airports</button>{onBulk&&<button disabled={busy} onClick={onBulk}>Change aircraft types in bulk</button>}</details>{networkCheck}</section><div className="compact-list route-overview-list">{filtered.map(r=><button key={r.key} className="compact-record route-overview-card" onClick={()=>onSelect(r.key)}><span className="route-overview-heading"><strong>{shortAirport(r.origin)} ⇄ {shortAirport(r.destination)}</strong><span className={r.departures?r.net<0?"route-result-negative":"route-result-positive":""}>{!r.legs.length?"Planning only":!r.departures?"No flights this week":`${r.unassigned?"Partial: ":""}${currency(r.net)}/wk forecast`}</span></span><small>{r.distanceKm} km · {r.departures} flights/week</small><small>{r.departures?number(r.outbound.bookings+r.inbound.bookings)+" expected passengers · ":""}{number(r.outbound.marketTotal+r.inbound.marketTotal)} market/week <span aria-hidden="true">›</span></small></button>)}{!filtered.length&&<section>{rows.length?"No matching routes.":"No routes yet. Choose New route to get started."}</section>}</div></>;
}
