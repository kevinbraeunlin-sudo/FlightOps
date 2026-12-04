import React,{useState} from "react";
import {dutyDay,dutyConflicts,DUTY_DAY} from "./dutyBoard.js";
import {getAirline} from "./airlines.js";
import {formatZone} from "./timezone.js";
import type {Profile} from "./AirlineSetup";
const DAY=DUTY_DAY;
const hm=(n:number)=>formatZone(n,"UTC","time").slice(0,5);
const code=(a:any)=>a?.iata||a?.icao||a?.ident||"—";
const pct=(ms:number)=>ms/DAY*100+"%";
const date=(n:number)=>new Date(n).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});
const sourceText=(s:string)=>s==="record"?"Recorded assignment":s==="forecast"?"Forecast":"Estimated ground time";
export default function AircraftDutyBoard({profile,aircraftId,range,intervals,now,asOf,available=true,truncated=false,week=false}:{profile:Profile;aircraftId:number;range:{start:number;end:number};intervals:any[];now:number;asOf?:number;available?:boolean;truncated?:boolean;week?:boolean}){
 const [selected,setSelected]=useState<string|null>(null),aircraft=profile.fleet?.find(a=>a.id===aircraftId),prefix=getAirline(profile.airlineIcao)?.iata||profile.airlineIcao;
 const active=intervals.find(a=>a.id===selected),days=Array.from({length:week?7:1},(_,i)=>range.start+i*DAY),hours=Array.from({length:13},(_,i)=>i*2),conflicts=dutyConflicts(intervals);
 if(!available)return <p className="hint">Forecast unavailable at this simulation time. Recorded history remains accessible.</p>;
 return <><div className="compact-title"><strong>{date(range.start)}{week?" – "+date(range.end-DAY):""}</strong><small>UTC</small></div>
 {asOf!==undefined&&<small>Forecast as of {formatZone(asOf,"UTC")}</small>}
 {truncated&&<p className="hint">Forecast coverage is incomplete; gaps do not imply availability.</p>}
 {conflicts.length>0&&<p className="ops-warn" role="status">{conflicts.length} overlapping duty interval{conflicts.length===1?"":"s"} · review estimates</p>}
 <div className={"weekly-board duty-board "+(week?"duty-week":"duty-today")}><div className="weekly-clock"><div className="weekly-head">UTC</div><div className="weekly-track">{hours.map(h=><small key={h} style={{top:h/24*100+"%"}}>{String(h).padStart(2,"0")}:00</small>)}</div></div>{days.map(day=>{
 const data=dutyDay(intervals,day,now,aircraft?.acquiredAt);
 return <div key={day} className="weekly-day"><div className={"weekly-head"+(now>=day&&now<day+DAY?" duty-current-day":"")}>{week?new Date(day).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",timeZone:"UTC"}):date(day)}</div>
 <div className="weekly-track">{hours.map(h=><i key={h} style={{top:h/24*100+"%"}}/>)}{data.gaps.map(g=><div key={g.from} className="duty-gap" title={g.label} style={{top:pct(g.from-day),height:pct(g.to-g.from)}}>{!week&&g.to-g.from>=3600000?g.label:""}</div>)}
 {data.visible.map(a=><button key={a.id} className={"duty-segment "+a.kind+" "+a.source+(selected===a.id?" selected":"")} style={{top:pct(a.from-day),height:pct(a.to-a.from)}} aria-label={a.label+" "+hm(a.start)+"–"+hm(a.end)+" "+sourceText(a.source)} aria-pressed={selected===a.id} onClick={()=>setSelected(selected===a.id?null:a.id)}>{week?<span>{a.kind==="flight"?code(a.flight.origin):""}</span>:<><span>{a.kind==="flight"?prefix+a.flight.number+" · "+a.label:a.label}</span>{a.to-a.from>=3600000&&<small>{hm(a.start)}–{hm(a.end)} · {sourceText(a.source)}</small>}</>}{week&&a.kind==="flight"&&<span>{code(a.flight.destination)}</span>}</button>)}
 {now>=day&&now<day+DAY&&<div className="duty-now" style={{top:pct(now-day)}}><span>{!week?hm(now):""}</span></div>}</div></div>;
 })}</div>
 <div className="duty-legend"><span className="record">Recorded flight</span><span className="forecast">Forecast flight</span><span className="turnaround">Ground service</span><span className="taxi-out">Mapped taxi</span><span className="preparation">Preparation estimate</span><span className="blocked">Ground issue</span></div>
 {active&&<div className="board-details duty-details"><strong>{prefix}{active.flight.number} · {active.label}</strong><small>{formatZone(active.start,"UTC")} → {formatZone(active.end,"UTC")}</small><small>{sourceText(active.source)}{active.flight.departure>active.flight.scheduled?" · delay +"+Math.round((active.flight.departure-active.flight.scheduled)/60000)+" min":""}</small>{active.flight.gates?.departure?.label&&<small>Departure stand {active.flight.gates.departure.label}</small>}{active.flight.gates?.arrival?.label&&<small>Arrival stand {active.flight.gates.arrival.label}</small>}{active.flight.reason&&<small className="ops-warn">{active.flight.reason}</small>}</div>}
 {!week&&intervals.length===0&&<small>No duty intervals recorded or assigned for this date.</small>}
 <small>Unallocated time is not a reservation or guarantee of availability. Past gaps may reflect missing history. Ground preparation and historical service are estimates.</small></>;
}
