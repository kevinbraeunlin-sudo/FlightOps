import {currency} from "./gameConfig.js";
import React,{useState,useMemo} from "react";
import TimeRateControl from "./TimeRateControl";
import {getAircraft} from "./aircraft.js";
import {airlineCabin,sameCabin,supportsAirlineCabin} from "./airlineCabins.js";
import {CABIN_CLASSES,cabinStats} from "./cabin.js";
import {seatsPerRow,updateCabinRows,rowLimit} from "./cabinLayout.js";
import {getAirline} from "./airlines.js";
import {flightPassengerSummary,flightHasIssue,flightIsActive,boardRotationIndex,boardRotation,datedFlightTime,boardStartupReturn,boardMissingInbound} from "./flightBoardPresentation.js";
import type {Profile} from "./AirlineSetup";
const DAY=86400000;
const hm=(t:number|null|undefined)=>Number.isFinite(t)?new Date(t!).toISOString().slice(11,16):"—";
const code=(a:any)=>a?.iata||a?.icao||a?.ident||"—";
const flightTime=(t:number|null|undefined,scheduled:number)=>Number.isFinite(t)?hm(t)+(Math.floor(t!/DAY)>Math.floor(scheduled/DAY)?" +"+(Math.floor(t!/DAY)-Math.floor(scheduled/DAY))+"d":"")+" Z":"—";
const n=(x:number|null|undefined)=>x==null?"—":x.toLocaleString("en-US");
const classes=[["economy","Economy"],["premium","Premium"],["business","Business"],["first","First"]];
const bookingStatus=(s:string)=>({open:"Bookings open",closed:"Bookings closed",departed:"Departed",completed:"Flight completed",unassigned:"No aircraft assigned",untracked:"Booking data unavailable"}[s]||"Booking data unavailable");
function Stat({label,value}:{label:string;value:React.ReactNode}){return <div><small>{label}</small><strong>{value}</strong></div>}
function CabinReview({r,profile,busy,act}:{r:any;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>}){
 const aircraft=profile.fleet?.find(a=>a.id===r.aircraftId),model=getAircraft(aircraft?.modelId),standard=model&&supportsAirlineCabin(model)?airlineCabin(profile,model):null;
 const [draft,setDraft]=useState<any>(null),[id,setId]=useState("premium");
 if(!model||!standard||!aircraft||!r.booking?.requested)return null;
 const cabin=draft??standard,section=CABIN_CLASSES.find(c=>c.id===id)!,rowSize=seatsPerRow(model,id,cabin[id].style),rows=Math.ceil(cabin[id].count/rowSize),limit=rowLimit(model,cabin,id);
 const current=cabinStats(model,standard),next=cabinStats(model,cabin),requests=r.booking.requested;
 const change=(value:number)=>setDraft(updateCabinRows(model,cabin,id,value));
 const estimate=(c:any)=>CABIN_CLASSES.reduce((s,k)=>s+Math.min(requests[k.id]??0,c[k.id].count),0);
 return <details className="poe-extra"><summary>Review future cabin standard</summary><small>{model.model} · compare future orders using this flight's recorded requests. Installed cabins and existing reservations remain unchanged.</small>
 <label>Cabin class<select value={id} onChange={e=>setId(e.target.value)}>{CABIN_CLASSES.slice(1).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
 <div className="poe-line"><span>{section.label}</span><strong>{cabin[id].count} seats · {requests[id]??0} requests</strong></div><div className="planner-directions"><button disabled={busy||rows<=0} onClick={()=>change(rows-1)}>− {rowSize} seats</button><button disabled={busy||rows>=limit} onClick={()=>change(rows+1)}>+ {rowSize} seats</button></div>
 <div className="poe-line"><span>Economy</span><strong>{standard.economy.count} → {cabin.economy.count}</strong></div>
 <div className="poe-line"><span>Total capacity</span><strong>{current.total} → {next.total}</strong></div><div className="poe-line"><span>Recorded requests accommodated</span><strong>{estimate(standard)} → {estimate(cabin)}</strong></div><small>Single-flight comparison, without new demand or fare assumptions. Review other routes before committing.</small>
 <div className="planner-directions"><button disabled={busy||!draft} onClick={()=>setDraft(null)}>Reset preview</button><button disabled={busy||!next.valid||sameCabin(cabin,standard)} onClick={async()=>{if(confirm("Save this cabin as the standard for future "+model.model+" orders? No installed cabins or booked flights will change.")&&await act({type:"saveAirlineCabin",modelId:model.id,cabin}))setDraft(null);}}>Save future standard</button></div></details>;
}
function PassengerDetails({r,at,profile,busy,act}:{r:any;at:number;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>}){
 const p=flightPassengerSummary(r,at);
 return <div className="poe-pax-details">
  <h4>Passengers</h4>
  <div className="poe-passenger-grid">
   <Stat label="Estimated demand" value={n(p.demand)}/>
   <Stat label="Booking requests" value={n(p.requested)}/>
   <Stat label="Confirmed bookings" value={n(p.booked)}/>
   <Stat label="Available seats" value={n(p.free)}/>
  </div>
  <div className="poe-line"><span>Total seats</span><strong>{n(p.seats)}</strong></div>
  <div className="poe-line"><span>Requests not accommodated</span><strong>{n(p.denied)}</strong></div>
  {p.boarded!=null&&<div className="poe-line"><span>Passengers boarded</span><strong>{n(p.boarded)}</strong></div>}
  {p.transported!=null&&<div className="poe-line"><span>Passengers transported</span><strong>{n(p.transported)}</strong></div>}
  <small>{bookingStatus(r.booking?.status)}{r.booking?.status==="open"?" · updated automatically":""}</small>
  <details className="poe-extra"><summary>How bookings work</summary><p>Estimated demand is this flight's share of the simulated directional market, before ticket prices. It is not a reservation or a seat count. Booking requests are the passengers who have requested a ticket so far at the published fares. Confirmed bookings are requests with a seat in the relevant cabin. Bookings close 30 minutes before scheduled departure. The game records boarded passengers at actual pushback/departure (OUT), and transported passengers at arrival at the gate (IN). No separate boarding count is available before OUT. Ticket revenue is settled at IN.</p></details>
  {r.demand&&<details className="poe-extra"><summary>Cabin classes &amp; fares</summary><table className="poe-cabin-table"><thead><tr><th>Class</th><th>Booked / seats</th><th>Fare (USD)</th></tr></thead><tbody>{classes.map(([k,label])=><tr key={k}><th scope="row">{label}</th><td>{n(r.booking?.booked?.[k])} / {n(r.demand.seatsByClass?.[k])}</td><td>{r.fares?.[k]!=null?currency(r.fares[k]):"—"}</td></tr>)}</tbody></table><small>One-way published fares. Existing reservations retain their published prices. Change future fares in flight planning.</small><CabinReview key={r.aircraftId??"none"} r={r} profile={profile} busy={busy} act={act}/></details>}
 </div>
}
function FlightCard({r,rotation,startupGap,missingInbound,at,prefix,profile,busy,act}:{startupGap:boolean;missingInbound:boolean;r:any;rotation:any;at:number;prefix:string;profile:Profile;busy:boolean;act:(a:any)=>Promise<boolean>}){
 const p=flightPassengerSummary(r,at),issue=flightHasIssue(r,startupGap),late=r.actual.OUT==null&&r.expectedDeparture>r.scheduled,actualLate=r.actual.OUT!=null&&r.actual.OUT>r.scheduled;
 const status=startupGap?"No inbound at startup":issue?r.status==="No aircraft"?(missingInbound?"No linked inbound":"No aircraft"):r.status:r.actual.OUT==null&&rotation?.isReturn&&rotation.same&&!rotation.arrived?"Awaiting inbound":r.status;
 const tone=issue?"problem":r.actual.IN!=null?"complete":late?"late":"normal";
 return <details className={"poe-flight-card "+tone}>
  <summary>
   <div className="poe-flight-head"><span className="poe-flight-time"><strong>{hm(r.scheduled)}</strong><small>STD · UTC</small></span><span className="poe-flight-route"><strong>{prefix}{r.number} · {code(r.origin)} → {code(r.destination)}</strong><small>{r.registration??(startupGap?"Not operated":"Unassigned")}{r.modelId?" · "+(getAircraft(r.modelId)?.icao??r.modelId):""}</small></span><span className="poe-flight-chevron" aria-hidden="true">⌄</span></div>
   <div className="poe-flight-meta"><strong className={"poe-flight-state "+tone}>{status}</strong>{late?<span className="poe-delay">ETD {flightTime(r.expectedDeparture,r.scheduled)}</span>:actualLate?<span className="poe-delay">OUT +{Math.floor((r.actual.OUT-r.scheduled)/60000)} min</span>:r.actual.IN!=null?<small>IN {flightTime(r.actual.IN,r.scheduled)}</small>:null}</div>
   {!startupGap&&<><div className="poe-load"><span>{p.label} <strong>{n(p.count)} / {n(p.seats)}</strong></span><span>{p.load==null?"":p.load+"%"}</span></div>
   {p.load!=null&&<progress value={Math.min(100,p.load)} max={100} aria-label={p.label+" seat occupancy"}/>}
   {p.demand!=null&&<div className="poe-flight-meta poe-demand-line"><small>Demand est. <strong>{n(p.demand)}</strong></small><small>{p.free==null?"Seat availability unknown":r.aircraftId==null?"No seats assigned":n(p.free)+" seats free"}</small></div>}
   </>}{startupGap&&<small>First return follows the first scheduled outbound. No extra aircraft is required for this startup entry.</small>}{rotation&&<div className={"poe-rotation-note "+(rotation.status==="Aircraft missing"||rotation.status==="Different aircraft"?"poe-delay":"")}><span>{rotation.isReturn?"Inbound":"Return"} {rotation.number?prefix+rotation.number:"—"} · {datedFlightTime(rotation.scheduled)} Z</span><strong>{rotation.status}</strong></div>}
  </summary>
  <div className="poe-flight-detail">
   {issue&&<div className="poe-problem-note"><strong>{r.status==="No aircraft"?(missingInbound?"No linked inbound on this date":"Aircraft not assigned"):r.status}</strong><small>{r.reason??"No confirmed assignment or operational route."}</small>{r.requiredModelId&&<small>Required type: {getAircraft(r.requiredModelId)?.model??r.requiredModelId} · review this rotation in Plan flights &amp; fares.</small>}</div>}
   <div className="poe-line"><span>Scheduled departure</span><strong>{datedFlightTime(r.scheduled)} Z</strong></div><small>{code(r.origin)} local · {datedFlightTime(r.scheduled,r.origin?.zone??"UTC")}</small>
   <div className="poe-line"><span>{r.actual.IN!=null?"Actual arrival":"Estimated arrival"}</span><strong>{datedFlightTime(r.actual.IN??r.estimatedArrival)} Z</strong></div><small>{code(r.destination)} local · {datedFlightTime(r.actual.IN??r.estimatedArrival,r.destination?.zone??"UTC")}</small>
   {rotation&&<div className="poe-line"><span>{rotation.isReturn?"Inbound":"Return"} scheduled</span><strong>{datedFlightTime(rotation.scheduled)} Z</strong></div>}
   {rotation&&!rotation.isReturn&&<small>{code(r.destination)} local · {datedFlightTime(rotation.scheduled,r.destination?.zone??"UTC")}</small>}
   {rotation?.isReturn&&rotation.same&&<div className="poe-line"><span>{rotation.arrived?"Inbound actual IN":"Inbound estimated IN"}</span><strong>{flightTime(rotation.actualIn??rotation.estimatedArrival,r.scheduled)}</strong></div>}
   {r.turnaround?.plannedReadyAt!=null&&<div className="poe-line"><span>Turnaround ready (plan)</span><strong>{flightTime(r.turnaround.plannedReadyAt,r.scheduled)}</strong></div>}
   <div className="poe-line"><span>Gate</span><strong>{r.gate??"Not assigned"}</strong></div>
   {startupGap?<small>No preceding outbound was published before this return. The saved schedule and flight history have not been changed.</small>:<PassengerDetails r={r} at={at} profile={profile} busy={busy} act={act}/>}
   <details className="poe-extra"><summary>Actual flight times</summary><div className="poe-time-grid">{[["OUT","Off-block"],["OFF","Takeoff"],["ON","Landing"],["IN","On-block"]].map(([k,label])=><Stat key={k} label={label} value={flightTime(r.actual[k],r.scheduled)}/>)}</div>{r.reason&&!issue&&<small>{r.reason}</small>}</details>
   {r.settlement&&<details className="poe-extra"><summary>Flight result · {currency(r.settlement.net)}</summary><div className="poe-line"><span>Revenue</span><strong>{currency(r.settlement.revenue)}</strong></div>{Object.entries(r.settlement.costs).map(([k,v])=><div key={k} className="poe-line"><span>{k}</span><strong>{currency(Number(v))}</strong></div>)}<small>Estimated costs · settled at actual IN.</small></details>}
  </div>
 </details>
}
export default function PoeOperationsPage({profile,view,now,busy,act,go,paused,rate,togglePause,fleet=false}:{profile:Profile;view:any;now:number;busy:boolean;act:(a:any)=>Promise<boolean>;go:(s:string)=>void;paused:boolean;rate:number;togglePause:()=>void;fleet?:boolean}){
 const [filter,setFilter]=useState("all"),[day,setDay]=useState(0);
 const start=Math.floor(now/DAY)*DAY+day*DAY;
 const all=useMemo(()=>(view.flights||[]).filter((r:any)=>r.scheduled>=start&&r.scheduled<start+DAY||day===0&&flightIsActive(r)&&r.scheduled<start).sort((a:any,b:any)=>a.scheduled-b.scheduled||a.routeId-b.routeId),[view.flights,start,day]);
 const rotations=useMemo(()=>boardRotationIndex(profile,view.flights||[],Math.min(start,...all.map((r:any)=>r.scheduled)),start+DAY,{plannedUntil:view.plannedUntil,startedAt:view.startedAt}),[profile,view.flights,start,all,view.plannedUntil,view.startedAt]);
 const active=all.filter(flightIsActive),issues=all.filter((r:any)=>flightHasIssue(r,boardStartupReturn(r,rotations))),complete=all.filter((r:any)=>r.actual.IN!=null);
 const rows=filter==="active"?active:filter==="issues"?issues:all;
 const prefix=getAirline(profile.airlineIcao)?.iata||profile.airlineIcao;
 const canStart=!!profile.fleet?.length&&profile.routes?.some(r=>r.enabled);
 if(!view.active)return <section><h2>Start operations</h2><p>Acquire an aircraft and create a rotation before starting.</p><div className="split"><button disabled={busy} onClick={()=>go("Market")}>Acquire aircraft</button><button disabled={busy} onClick={()=>go("Schedule")}>Plan flights</button></div><button className="primary" disabled={busy||!canStart} onClick={()=>{if(confirm("Start POE operations? Export a backup first."))act({type:"startPoeOperations",confirmed:true});}}>Start operations</button><small>Flight airports need downloaded infrastructure and compatible parking.</small></section>;
 return <>
 <section className="poe-day-board">
  <div className="compact-title"><h2>{fleet?"Fleet status":"Daily flights"}</h2><small>{hm(view.at)} Z · {paused?"Paused":view.rewound?"Clock rewound":view.catchingUp?"Catching up":rate+"×"}</small></div>
  {view.rewound&&<p role="alert">Clock is before the saved checkpoint. Move time forward to resume.</p>}
  {!fleet?<><div className="poe-date-nav"><button onClick={()=>setDay(d=>d-1)} aria-label="Previous day">←</button><button className="poe-date-label" onClick={()=>setDay(0)} aria-label="Return to today">{day===0?"Today":day===1?"Tomorrow":day===-1?"Yesterday":new Date(start).toISOString().slice(0,10)}<small>{new Date(start).toISOString().slice(0,10)} · UTC</small></button><button onClick={()=>setDay(d=>d+1)} aria-label="Next day">→</button></div>
  <div className="poe-day-kpis"><Stat label="Flights" value={all.length}/><Stat label="Active" value={active.length}/><Stat label="Arrived" value={complete.length}/><Stat label="Issues" value={issues.length}/></div>
  <div className="ops-filters">{[["all","All"],["active","Active"],["issues","Issues"]].map(([k,label])=><button key={k} className={filter===k?"primary":""} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{label}</button>)}</div>
  {rows.length?rows.map((r:any)=><FlightCard key={r.routeId+":"+r.scheduled} r={r} rotation={boardRotation(r,rotations)} startupGap={boardStartupReturn(r,rotations)} missingInbound={boardMissingInbound(r,rotations)} at={view.at} prefix={prefix} profile={profile} busy={busy} act={act}/>):<p>{filter==="issues"?"No issues for this day.":filter==="active"?"No active flights.":"No flights in this view."}</p>}
  <small className="poe-board-foot">Times in UTC · tap a flight for passengers, fares and rotation details.</small></>:view.tails.map((t:any)=><details key={t.id} className="poe-fleet-card"><summary>{t.aircraft.registration} · {getAircraft(t.modelId)?.icao} · {t.phase}</summary><small>{code(t.airport)} · Stand {t.stand?.label??"—"}</small>{t.last&&<p>{code(t.last.origin)} → {code(t.last.destination)} · {t.last.number}</p>}{(t.tasks||[]).map((x:any)=><small key={x.id}>{x.id} · {x.status} · {hm(x.end)} Z</small>)}<strong>Next duties</strong>{t.duties.slice(t.nextIndex,t.nextIndex+5).map((d:any)=><small key={d.routeId+":"+d.scheduled}>{new Date(d.scheduled).toISOString().slice(0,10)} · {hm(d.scheduled)} Z · {d.number}</small>)}</details>)}
 </section>
 <section className="poe-board-actions"><div className="poe-action-buttons"><button onClick={()=>go("Schedule")}>Plan flights &amp; fares</button><button onClick={()=>go("Market")}>Acquire aircraft</button><button onClick={()=>go(fleet?"Flights":"Fleet")}>{fleet?"Daily flights":"Fleet"}</button></div><details className="poe-extra"><summary>Simulation &amp; operating result</summary><TimeRateControl rate={rate} paused={paused} busy={busy} change={r=>act({type:"setTimeRate",rate:r})} onPause={togglePause}/><div className="poe-line"><span>Total operating result</span><strong>{currency(view.operatingNetUsd??0)}</strong></div><small>Settled at actual arrival at the gate. Forecast through {new Date(view.plannedUntil).toISOString().slice(0,16).replace("T"," ")} Z.</small>{view.cancelledBookings>0&&<small>Cancelled reservations after schedule edits: {view.cancelledBookings}</small>}</details></section>
 </>;
}
