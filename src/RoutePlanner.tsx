import React,{useMemo,useState} from "react";
import type {Homebase,Profile} from "./AirlineSetup";
import {AIRCRAFT,getAircraft} from "./aircraft.js";
import {aircraftCabinChoices} from "./routePlanning.js";
import {distanceNm} from "./schedule.js";
import {shortAirport} from "./routeGroups.js";
import {currency} from "./gameConfig.js";
import {suggestedFares,FARE_CLASSES} from "./ticketFares.js";
import {weeklyMarket,weeklyAircraftPreview,recommendFrequency,rankWeeklyAircraft} from "./weeklyDemandPlanning.js";
const num=(n:number)=>Math.round(n).toLocaleString("en-US");
const pct=(n:number|null)=>n==null?"—":Math.round(n*100)+"%";
type Fares=Record<string,number>;
type Mode="schedule"|"frequency"|"aircraft";
export default function RoutePlanner({profile,origin,destination,legs,onBack,now,draft=false,onApplyFares,onApplyType,canApplyReverse=false}:{now:number;profile:Profile;origin:Homebase;destination:Homebase;legs:any[];onBack:()=>void;draft?:boolean;canApplyReverse?:boolean;onApplyFares?:(fares:Fares,reverse:boolean)=>void;onApplyType?:(modelId:string)=>void}){
 const owned=new Set((profile.fleet||[]).map(a=>a.modelId));
 const [reverse,setReverse]=useState(false),[mode,setMode]=useState<Mode>("schedule"),[frequency,setFrequency]=useState(2),[onlyOwned,setOnlyOwned]=useState(owned.size>0);
 const [selected,setSelected]=useState(""),[choice,setChoice]=useState<Record<string,string>>({}),[fareLevels,setFareLevels]=useState<Record<string,number>>({});
 const from=reverse?destination:origin,to=reverse?origin:destination,nm=distanceNm(from,to),direction=from.id+":"+to.id;
 const market=useMemo(()=>weeklyMarket(profile,from,to,now,legs),[profile,from,to,Math.floor(now/86400000),legs]);
 const totalBase=market.reduce((n,d)=>n+d.expected,0),scheduled=market.reduce((n,d)=>n+d.scheduled,0);
 const models=AIRCRAFT.filter(a=>a.marketEligible&&a.role!=="cargo"&&a.maxPassengers>0&&Number.isFinite(a.rangeNm)&&a.rangeNm>=nm&&(!onlyOwned||owned.has(a.id)));
 const cabinChoices=(m:any)=>aircraftCabinChoices(profile,m);
 const config=(m:any)=>{const cs=cabinChoices(m);return cs.find(x=>x.key===choice[m.id])??cs.find(x=>x.key.startsWith("aircraft:"))??cs[0];};
 const directionalLegs=legs.filter(r=>r.enabled&&r.origin?.id===from.id&&r.destination?.id===to.id);
 const reference=suggestedFares(nm),published=directionalLegs.map(r=>r.fares??reference);
 const common=published.length&&published.every(f=>FARE_CLASSES.every(k=>f[k]===published[0][k]))?published[0]:null;
 const baseFares=common??reference,level=fareLevels[direction]??100;
 const fares=Object.fromEntries(FARE_CLASSES.map(k=>[k,Math.max(1,Math.min(50000,Math.round(baseFares[k]*level/100)))]));
 const preview=(m:any,f:number|null)=>weeklyAircraftPreview(profile,from,to,market,m,config(m).cabin,f,1,fares);
 const effectiveMode=mode==="schedule"&&scheduled===0?"frequency":mode;
 const ranked=useMemo(()=>effectiveMode==="aircraft"?[]:rankWeeklyAircraft(models.map(model=>({model,result:preview(model,effectiveMode==="schedule"?null:frequency)}))),[profile,from,to,market,onlyOwned,effectiveMode,frequency,level,choice,JSON.stringify(baseFares)]);
 const model=models.find(m=>m.id===selected)??ranked[0]?.model??models[0];
 const current=model?config(model):null;
 const frequencySuggestion=useMemo(()=>effectiveMode==="aircraft"&&model?recommendFrequency(f=>preview(model,f)):null,[effectiveMode,model?.id,profile,from,to,market,level,choice,JSON.stringify(baseFares)]);
 const result=model?(effectiveMode==="aircraft"?frequencySuggestion?.result:preview(model,effectiveMode==="schedule"?null:frequency)):null;
 const switchMode=(m:Mode)=>{setMode(m);if(m!=="aircraft")setSelected("");};
 const weekLabel=new Date(market[0].at).toISOString().slice(0,10)+" – "+new Date(market[6].at).toISOString().slice(0,10);
 return <section className="route-planner"><button onClick={onBack}>← {draft?"Flight editor":"Route"}</button><div className="compact-title"><h2>Demand &amp; Planning</h2><small>{num(nm)} nm</small></div>
 <div className="planner-directions"><button className={!reverse?"primary":""} onClick={()=>{setReverse(false);setSelected("");}}>{shortAirport(origin)} → {shortAirport(destination)}</button><button className={reverse?"primary":""} onClick={()=>{setReverse(true);setSelected("");}}>{shortAirport(destination)} → {shortAirport(origin)}</button></div>
 <div className="homebase-summary" aria-live="polite"><small>Next 7 days · {weekLabel} UTC</small><div className="compact-title"><strong>Weekly demand</strong><strong style={{fontSize:"1.55rem"}}>{num(result?.requested??totalBase)} pax</strong></div><small>{result?num(totalBase)+" at standard fares · estimated interest at selected prices":"Estimated interest at standard fares"}</small><div className="compact-title"><span>Scheduled departures</span><strong>{scheduled} / week</strong></div></div>
 <label>Ticket prices · {level}%<input aria-label="Ticket price level" type="range" min="50" max="170" step="5" value={level} onChange={e=>{setFareLevels(old=>({...old,[direction]:Number(e.target.value)}));if(effectiveMode!=="aircraft")setSelected("");}}/></label><div className="compact-title"><strong>Economy {currency(fares.economy)}</strong><button onClick={()=>setFareLevels(old=>({...old,[direction]:100}))}>Reset</button></div>
 <small>{common?"Based on configured fares":"Based on standard fares"+(published.length?" · mixed published fares":"")} · one way · USD</small><details><summary>Other cabin prices</summary>{FARE_CLASSES.slice(1).map(k=><div key={k} className="compact-title"><span>{k}</span><strong>{currency(fares[k])}</strong></div>)}</details>
 {onApplyFares&&(!reverse||canApplyReverse)&&<button onClick={()=>onApplyFares(fares,reverse)}>Use these prices in flight editor</button>}
 <h3>Plan flights</h3><div className="planner-directions"><button className={effectiveMode==="frequency"?"primary":""} onClick={()=>switchMode("frequency")}>Choose frequency</button><button className={effectiveMode==="aircraft"?"primary":""} onClick={()=>switchMode("aircraft")}>Choose aircraft</button></div>{scheduled>0&&<button className={effectiveMode==="schedule"?"primary":""} onClick={()=>switchMode("schedule")}>Use existing weekly schedule</button>}
 {effectiveMode==="frequency"&&<label>Flights per day · one direction<input type="number" min="1" max="12" inputMode="numeric" value={frequency} onChange={e=>{setFrequency(Math.max(1,Math.min(12,Math.floor(Number(e.target.value)||1))));setSelected("");}}/></label>}
 <label className="airport-check"><input type="checkbox" checked={onlyOwned} onChange={e=>{setOnlyOwned(e.target.checked);setSelected("");}}/> Owned aircraft only</label>
 {model&&current?<><label>Aircraft<select value={model.id} onChange={e=>setSelected(e.target.value)}>{models.map(m=><option key={m.id} value={m.id}>{m.model} · {owned.has(m.id)?"Owned":"Market"}</option>)}</select></label><label>Cabin<select value={current.key} onChange={e=>setChoice(old=>({...old,[model.id]:e.target.value}))}>{cabinChoices(model).map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label>{onApplyType&&owned.has(model.id)&&<button onClick={()=>onApplyType(model.id)}>Use this type in flight editor</button>}
 {result&&<div className="homebase-summary"><div className="compact-title"><strong>{effectiveMode==="aircraft"?"Suggested frequency":model.model+" · weekly plan"}</strong><strong>{effectiveMode==="aircraft"?frequencySuggestion?.frequency+" / day":result.departures+" flights"}</strong></div><small>{result.seatsPerFlight} seats per flight · {result.departures} departures/week</small><div className="planner-stats"><span><small>Expected bookings</small><strong>{num(result.booked)}</strong></span><span><small>Offered seats</small><strong>{num(result.seats)}</strong></span><span><small>Load factor</small><strong>{pct(result.loadFactor)}</strong></span><span><small>Unserved demand</small><strong>{num(result.unserved)}</strong></span></div><div style={{height:10,borderRadius:6,background:"rgba(128,128,128,.18)",overflow:"hidden"}}><div style={{height:"100%",width:pct(result.loadFactor??0),background:"var(--accent,#4285bc)"}}/></div><div className="compact-title"><span>Estimated operating result / week</span><strong>{currency(result.net)}</strong></div><small>{pct(result.coverage)} demand covered · scenario assumes this cabin on every departure.</small></div>}
 {effectiveMode!=="aircraft"&&ranked.length>0&&<><h3>Recommended aircraft</h3>{ranked.slice(0,3).map((x,i)=><button key={x.model.id} className={"homebase-summary "+(model.id===x.model.id?"selected":"")} onClick={()=>setSelected(x.model.id)}><div className="compact-title"><strong>{i+1}. {x.model.model}</strong><strong>{currency(x.result.net)}/wk</strong></div><small>{x.result.seatsPerFlight} seats · {pct(x.result.loadFactor)} load · {pct(x.result.coverage)} demand covered · {owned.has(x.model.id)?"Owned":"Market"}</small></button>)}<small>Ranks aircraft with at least 90% demand coverage by estimated profit; otherwise prioritizes coverage. Not a fleet availability check.</small></>}
 {effectiveMode==="aircraft"&&result&&<small>Suggests the fewest daily departures covering at least 90% of estimated weekly demand, up to 12/day. If that is not possible, shows best coverage.</small>}
 </>:<p className="hint">No aircraft with a known sufficient reference range. Disable Owned only to see market options.</p>}
 <details><summary>Daily breakdown</summary>{market.map((d,i)=>{const x=result?.days[i];return <div key={d.at} className="compact-title"><span>{new Date(d.at).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"})}</span><small>{num(x?.requested??d.expected)} pax · {x?.departures??d.scheduled} flights</small></div>})}</details>
 <small>Estimated future demand, not actual reservations. Changes here are previews; prices and aircraft are only applied when explicitly chosen in the editor and saved. Frequency suggestions do not create flights. Actual gate availability, rotations and published booking locks still apply.</small>
 </section>;
}
