import React,{useMemo,useState} from 'react';
import {groundAtcBoard,GROUND_ATC_ROLES} from './groundAtcBoard.js';
import {getAircraft} from './aircraft.js';
const hm=(at:number|null)=>Number.isFinite(at)?new Date(at!).toISOString().slice(11,19)+' Z':'—';
export default function GroundAtcBoard({state,scenario,onSelect}:{state:any;scenario:any;onSelect?:(id:number)=>void}){
 const board=useMemo(()=>groundAtcBoard(state,scenario),[state,scenario]);
 const [airport,setAirport]=useState(''),[role,setRole]=useState('all'),[selected,setSelected]=useState('');
 const airportRows=board.rows.filter((r:any)=>!airport||String(r.airportId)===airport);
 const rows=airportRows.filter((r:any)=>role==='all'||r.controller===role),owners=board.owners.filter((o:any)=>!airport||String(o.airportId)===airport);
 const shown=rows.find((r:any)=>r.flightKey===selected);
 return <div className="homebase-summary"><div className="compact-title"><strong>Ground ATC operations</strong><small>{hm(board.at)}</small></div><small>Live simulated strips · automatic controller decisions · read only</small>
 <label>Airport<select value={airport} onChange={e=>{setAirport(e.target.value);setSelected('');}}><option value="">All airports</option>{board.airports.map((a:any)=><option key={a.id} value={a.id}>{a.code}</option>)}</select></label>
 <div className="ops-filters">{['all',...GROUND_ATC_ROLES].map(k=><button key={k} className={role===k?'primary':''} aria-pressed={role===k} onClick={()=>{setRole(k);setSelected('');}}>{k==='all'?'All':k} · {k==='all'?airportRows.length:airportRows.filter((r:any)=>r.controller===k).length}</button>)}</div>
 {owners.length>0&&<details><summary>Protected runway operations · {owners.length}</summary>{owners.map((o:any,i:number)=><small key={i}>{board.airports.find((a:any)=>a.id===o.airportId)?.code??'—'} · {o.runway} · {o.stage} · aircraft #{o.aircraftId}</small>)}</details>}
 {!rows.length?<small>No current ground flight strips in this view.</small>:rows.map((r:any)=><button key={r.flightKey} className="flight-aircraft-card" aria-expanded={selected===r.flightKey} onClick={()=>{setSelected(s=>s===r.flightKey?'':r.flightKey);}} style={{width:'100%',textAlign:'left'}}><span className="compact-title"><strong>{r.callsign||r.flightKey} · {r.airportCode}</strong><span>{r.controller}</span></span><small>{r.registration??'—'} · {getAircraft(r.modelId)?.icao??r.modelId} · {r.standLabel??'—'}</small><small>{r.stage}{r.activeCrossing?' · crossing '+r.activeCrossing:r.nextCrossing?' · next '+r.nextCrossing:''}{r.wait?' · '+r.wait:''}</small></button>)}
 {shown&&<div className="homebase-summary"><div className="compact-title"><strong>{shown.callsign} · {shown.controller}</strong><small>{shown.speedKt==null?'—':shown.speedKt.toFixed(1)+' kt'}</small></div><small>STD {hm(shown.scheduled)} · ready {hm(shown.readyAt)} · departure {shown.departureRunway??'—'} · arrival {shown.arrivalRunway??'—'}</small>{shown.clearances.length?shown.clearances.map((c:any,i:number)=><div className="compact-title" key={i}><small>{hm(c.at)} · {c.controller} · {c.action}{c.detail?' · '+c.detail:''}</small><small>{c.type}</small></div>):<small>No recorded clearance yet.</small>}{onSelect&&<button onClick={()=>onSelect(shown.aircraftId)}>Inspect aircraft</button>}</div>}
 <small>Contact is not a runway reservation. Each crossing has its own clearance. Airborne strips are excluded; current runway reservations remain visible. Missing historical events are not reconstructed.</small></div>;
}
