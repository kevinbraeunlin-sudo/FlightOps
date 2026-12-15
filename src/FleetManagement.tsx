import React,{useEffect,useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAirline} from "./airlines.js";
import {LiveryPreview} from "./LiveryPreview";
import {currency} from "./gameConfig.js";
import {cabinStats,defaultCabin} from "./cabin.js";
import {airlineCabin,sameCabin,supportsAirlineCabin} from "./airlineCabins.js";
import CabinEditor from "./CabinEditor";
import {fleetAirportCode} from "./fleetPresentation.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {purchaseLiveries,aircraftDataReady} from "./fleet.js";
import {aircraftOptions} from "./aircraftOrder.js";
import {getGroundProfile,groundProfileStats} from "./groundTiming.js";
import {RotationPanel} from "./OperationsToday";
export function AircraftTaxiSpeed({aircraft,busy,act}:{aircraft:any;busy:boolean;act:(a:any)=>Promise<boolean>}){
 const saved=aircraft.maxTaxiSpeedKt??taxiDynamics(aircraft.modelId,1).straightKt;
 const [speed,setSpeed]=useState(saved);
 useEffect(()=>setSpeed(saved),[aircraft.id,saved]);
 return <div className="homebase-summary"><label>Maximum taxi speed · {speed} kt<input aria-label="Maximum taxi speed" type="range" min="10" max="35" step="1" value={speed} disabled={busy} onChange={e=>setSpeed(Number(e.target.value))}/></label><small>Applies to future POE taxi movements. Curves and runway exits have separate limits.</small><button disabled={busy||speed===saved} onClick={()=>act({type:"changeAircraftTaxiSpeed",id:aircraft.id,speedKt:speed})}>Save taxi speed</button></div>;
}
const hm=(n:number)=>new Date(n).toISOString().slice(11,16);
const date=(n:number)=>new Date(n).toISOString().slice(0,10);
export const flightLabel=(r:any,prefix:string)=>prefix+r.number+" · "+fleetAirportCode(r.origin)+" → "+fleetAirportCode(r.destination);
export function FleetRecord({row,prefix,onOpen}:{row:any;prefix:string;onOpen:()=>void}){
 const {aircraft:a,model:m}=row;
 return <button className="compact-record fleet-management-record" onClick={onOpen}><div className="fleet-record-head"><LiveryPreview small model={m} livery={m?.liveries.find((l:any)=>l.id===a.liveryId)}/><span className="record-main"><strong>{a.registration}</strong><small>{m?.model??a.modelId}</small></span><span className="fleet-status"><strong>{row.status}</strong><small>{row.location}{row.stand?.label&&row.airport?" · "+row.stand.label:""}</small></span></div></button>;
}
// One detail view for both engines. Runtime permissions remain authoritative.
export function AircraftDetails({row,profile,onBack,openAirport,go,busy,act,locked,poe,dispatch,forecast,now}:{row:any;profile:Profile;onBack:()=>void;openAirport:(id:number)=>void;go:(s:string)=>void;busy:boolean;act:(a:any)=>Promise<boolean>;locked:boolean;poe:boolean;dispatch:any;forecast:any[];now:number}){
 const [tab,setTab]=useState("overview"),{aircraft:a,model:m,tail}=row,prefix=getAirline(profile.airlineIcao)?.iata||profile.airlineIcao;
 const [cabin,setCabin]=useState(()=>m?(a.cabin??defaultCabin(m)):null);
 const stats=m&&cabin?cabinStats(m,cabin):null;
 const editable=!locked&&(!dispatch?.active||tail?.status==="Parked")&&a.acquiredAt<=row.at;
 const standard=m&&supportsAirlineCabin(m)?airlineCabin(profile,m):null;
 const matchesStandard=standard&&sameCabin(a.cabin??defaultCabin(m),standard);
 const savedSeats=m?cabinStats(m,a.cabin??defaultCabin(m)).total:null;
 const options=m?purchaseLiveries(m,profile.airlineIcao):[];
 const ground=m?groundProfileStats(getGroundProfile(profile,a.modelId)):null;
 return <section className="fleet-aircraft-detail"><button onClick={onBack}>← Fleet</button><div className="compact-title"><h2>{a.registration}</h2><strong>{row.status}</strong></div><small>{m?.model??a.modelId} · {row.location}{row.stand?.label&&row.airport?" · "+row.stand.label:""}</small><LiveryPreview model={m} livery={m?.liveries.find((l:any)=>l.id===a.liveryId)}/>
 <div className="route-direction-control">{[["overview","Overview"],["duties","Flights"],["settings","Settings"]].map(([id,label])=><button key={id} aria-pressed={tab===id} className={tab===id?"primary":""} onClick={()=>setTab(id)}>{label}</button>)}</div>
 {tab==="overview"&&<><div className="route-detail-stats"><div><small>Seats</small><strong>{savedSeats??"—"}</strong></div><div><small>Planned turnaround · type</small><strong>{ground?ground.minutes+" min":"—"}</strong></div></div>{row.turn&&<div className="homebase-summary"><strong>Service · {row.turn.label}</strong><progress max={1} value={row.turn.progress}/></div>}{tail?.preparation&&<small>Preparing {tail.preparation.number} · {tail.preparation.label}</small>}{row.current&&<div className="homebase-summary"><strong>Current · {flightLabel(row.current,prefix)}</strong></div>}{row.next&&<div className="homebase-summary"><strong>Next · {flightLabel(row.next,prefix)}</strong><small>{date(row.next.time)} · {hm(row.next.time)} UTC · {row.next.source==="forecast"?"Forecast":"Planned duty"}</small></div>}{row.airport&&<button onClick={()=>openAirport(row.airport.id)}>Airport →</button>}<details><summary>Aircraft details</summary><small>Acquired {date(a.acquiredAt)} · {currency(a.pricePaid)}{a.testFunded?" · test-funded":""}</small>{m&&<small>{aircraftDataReady(m)?"Reference complete":"Operational reference pending"}</small>}{m&&a.options&&aircraftOptions(m.id).map(g=><div key={g.id}><small>{g.label}</small><strong> · {g.options.find(o=>o.id===a.options?.[g.id])?.label||"—"}</strong></div>)}{tail?.tasks?.length>0&&<details><summary>Service tasks</summary>{tail.tasks.map((x:any)=><div className="compact-title" key={x.id}><span>{x.id}</span><small>{x.status} · {hm(x.end)} UTC</small></div>)}</details>}{row.checkpointStale&&<small>Saved checkpoint · clock catching up / rewound</small>}</details></>}
 {tab==="duties"&&<>{poe?<>{row.duties.length?row.duties.slice(0,50).map((d:any)=><div className="homebase-summary" key={d.routeId+":"+d.scheduled}><strong>{flightLabel(d,prefix)}</strong><small>{date(d.time)} · {hm(d.time)} UTC</small></div>):<p>No upcoming assigned flights in the loaded planning horizon.</p>}{row.duties.length>50&&<small>First 50 duties shown.</small>}</>:<RotationPanel profile={profile} view={dispatch} forecast={forecast} aircraftId={a.id} now={now}/>}<button onClick={()=>go("Flights")}>Flight board →</button></>}
 {tab==="settings"&&<><AircraftTaxiSpeed aircraft={a} busy={busy} act={act}/>{ground&&<div className="homebase-summary"><strong>Turnaround · {ground.minutes} min</strong><small>Shared by all aircraft of this type.</small><button onClick={()=>go("Aircraft types")}>Aircraft type settings →</button></div>}{!editable&&<small>{locked?"Cabin and livery are locked during active POE operations.":"Cabin and livery can be changed when parked and available."}</small>}{m&&<label>Livery<select value={a.liveryId||""} disabled={busy||!editable} onChange={e=>act({type:"changeAircraftLivery",id:a.id,liveryId:e.target.value||null})}><option value="">Unassigned</option>{options.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}{m&&cabin&&<details><summary>Cabin configuration · {savedSeats??"—"} seats{standard?(matchesStandard?" · Airline standard":" · Individual"):""}</summary>{editable?<>{standard&&<button disabled={busy||sameCabin(cabin,standard)} onClick={()=>setCabin(standard)}>Use airline standard cabin</button>}<CabinEditor model={m} value={cabin} onChange={setCabin} disabled={busy}/><button className="primary" disabled={busy||!stats?.valid} onClick={()=>act({type:"changeAircraftCabin",id:a.id,cabin})}>Save cabin</button></>:a.cabin?<CabinEditor model={m} value={a.cabin} readOnly/>:<small>No saved cabin configuration.</small>}</details>}</>}
 </section>;
}
