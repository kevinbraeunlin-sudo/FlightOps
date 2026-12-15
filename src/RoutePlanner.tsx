import React,{useMemo,useState} from "react";
import {fareBaseline} from "./routeFareEdits.js";
import type {Homebase,Profile} from "./AirlineSetup";
import {AIRCRAFT} from "./aircraft.js";
import {aircraftCabinChoices} from "./routePlanning.js";
import {CABIN_CLASSES} from "./cabin.js";
import {distanceNm} from "./schedule.js";
import {shortAirport} from "./routeGroups.js";
import {currency} from "./gameConfig.js";
import {suggestedFares,FARE_CLASSES} from "./ticketFares.js";
import {weeklyMarket,weeklyAircraftPreview,roundTripWeeklyPreview} from "./weeklyDemandPlanning.js";
import {planAircraftCabin,compareCabinPlans} from "./routeCabinOptimization.js";
import {sameCabin} from "./airlineCabins.js";
import {orderQuote,defaultOptions} from "./aircraftOrder.js";
const num=(n:number)=>Math.round(n).toLocaleString("en-US");
const pct=(n:number|null)=>n==null?"—":Math.round(n*100)+"%";
type Mode="schedule"|"frequency"|"aircraft"|"auto";
export default function RoutePlanner({profile,origin,destination,legs,onBack,now,draft=false,onApplyType}:{now:number;profile:Profile;origin:Homebase;destination:Homebase;legs:any[];onBack:()=>void;draft?:boolean;onApplyType?:(modelId:string)=>void}){
 const owned=new Set((profile.fleet||[]).map(a=>a.modelId));
 const [reverse,setReverse]=useState(false),[mode,setMode]=useState<Mode>("schedule"),[frequency,setFrequency]=useState(1),[onlyOwned,setOnlyOwned]=useState(draft&&owned.size>0);
 const [selected,setSelected]=useState(""),[choice,setChoice]=useState<Record<string,string>>({}),[optimize,setOptimize]=useState(false);
 const from=reverse?destination:origin,to=reverse?origin:destination,nm=distanceNm(from,to);
 const market=useMemo(()=>weeklyMarket(profile,from,to,now,legs),[profile,from,to,Math.floor(now/86400000),legs]);
 const reverseMarket=useMemo(()=>weeklyMarket(profile,to,from,now,legs),[profile,to,from,Math.floor(now/86400000),legs]);
 const totalBase=market.reduce((n,d)=>n+d.expected,0),scheduled=market.reduce((n,d)=>n+d.scheduled,0);
 const models=AIRCRAFT.filter(a=>a.marketEligible&&a.role!=="cargo"&&a.maxPassengers>0&&Number.isFinite(a.rangeNm)&&a.rangeNm>=nm&&(!onlyOwned||owned.has(a.id)));
 const cabinChoices=(m:any)=>aircraftCabinChoices(profile,m);
 const config=(m:any)=>{const cs=cabinChoices(m);return cs.find(x=>x.key===choice[m.id])??cs[0];};
 const directionalLegs=legs.filter(r=>r.enabled&&r.origin?.id===from.id&&r.destination?.id===to.id);
 const reference=suggestedFares(nm),{base:baseFares,mixed}=fareBaseline(directionalLegs,reference);
 const fares=baseFares;
 const reverseFares=fareBaseline(legs.filter(r=>r.enabled&&r.origin?.id===to.id&&r.destination?.id===from.id),reference).base;
 const paired=profile.operationsMode==="hub";
 const effectiveMode=mode==="schedule"&&scheduled===0?"auto":mode;
 const fixedFrequency=effectiveMode==="schedule"?null:effectiveMode==="frequency"?frequency:undefined;
 const markets=[{days:market,fares},...(paired&&effectiveMode!=="schedule"?[{days:reverseMarket,fares:reverseFares}]:[])];
 const preview=(m:any,cabin:any,f:number|null)=>paired&&f!=null?roundTripWeeklyPreview(profile,from,to,market,reverseMarket,m,cabin,f,fares,reverseFares):weeklyAircraftPreview(profile,from,to,market,m,cabin,f,1,fares);
 const plan=(m:any,optimized:boolean)=>planAircraftCabin({model:m,standard:optimized?cabinChoices(m)[0].cabin:config(m).cabin,markets,nm,frequency:fixedFrequency,preview:(c:any,f:number|null)=>preview(m,c,f),optimize:optimized});
 // Standard screening covers every range-compatible model; expensive layout
 // search is bounded to the leading four models plus any explicitly selected type.
 const baseline=useMemo(()=>effectiveMode==="aircraft"?[]:models.map(model=>({model,plan:plan(model,false)})).filter(x=>x.plan).sort((a,b)=>compareCabinPlans(a.plan,b.plan)||a.model.id.localeCompare(b.model.id)),[profile,market,reverseMarket,onlyOwned,effectiveMode,frequency,choice,JSON.stringify(fares),JSON.stringify(reverseFares)]);
 const ranked=useMemo(()=>{
  if(!optimize||effectiveMode==="aircraft")return baseline;
  const shortlist=baseline.slice(0,4);const explicit=baseline.find(x=>x.model.id===selected);
  if(explicit&&!shortlist.includes(explicit))shortlist.push(explicit);
  return shortlist.map(x=>({model:x.model,plan:plan(x.model,true)})).filter(x=>x.plan).sort((a,b)=>compareCabinPlans(a.plan,b.plan)||a.model.id.localeCompare(b.model.id));
 },[baseline,optimize,selected]);
 const model=models.find(m=>m.id===selected)??ranked[0]?.model??models[0];
 const single=useMemo(()=>effectiveMode==="aircraft"&&model?plan(model,optimize):null,[profile,model?.id,optimize,market,reverseMarket,choice,JSON.stringify(fares),JSON.stringify(reverseFares),effectiveMode]);
 const chosen=effectiveMode==="aircraft"?single:ranked.find(x=>x.model.id===model?.id)?.plan;
 const current=model?config(model):null;
 const activeCabin=chosen?.cabin??current?.cabin;
 const scenario=chosen?.result??null,result=scenario?.outbound??scenario,pair=scenario?.outbound?scenario:null;
 const frequencySuggestion=chosen;
 const comparison=useMemo(()=>optimize&&model&&chosen?preview(model,cabinChoices(model)[0].cabin,chosen.frequency):null,[profile,model?.id,optimize,chosen,market,reverseMarket,JSON.stringify(fares),JSON.stringify(reverseFares)]);
 const order=useMemo(()=>model&&activeCabin?orderQuote(model,activeCabin,defaultOptions(model.id)):null,[model?.id,activeCabin]);
 const switchMode=(m:Mode)=>{setMode(m);if(m!=="aircraft")setSelected("");};
 const weekLabel=new Date(market[0].at).toISOString().slice(0,10)+" – "+new Date(market[6].at).toISOString().slice(0,10);
 return <section className="route-planner"><button onClick={onBack}>← {draft?"Flight editor":"Route"}</button><div className="compact-title"><h2>Demand &amp; Planning</h2><small>{num(nm)} nm</small></div>
 <div className="planner-directions"><button className={!reverse?"primary":""} onClick={()=>{setReverse(false);setSelected("");}}>{shortAirport(origin)} → {shortAirport(destination)}</button><button className={reverse?"primary":""} onClick={()=>{setReverse(true);setSelected("");}}>{shortAirport(destination)} → {shortAirport(origin)}</button></div>
 <div className="homebase-summary" aria-live="polite"><small>Next 7 days · {weekLabel} UTC</small><div className="compact-title"><strong>Weekly market demand</strong><strong style={{fontSize:"1.55rem"}}>{num(totalBase)} pax</strong></div><small>{num(totalBase/7)} pax/day on average · market estimate before price response</small>{result&&<div className="compact-title"><span>Airline booking interest</span><strong>{num(result.airlineDemand)} pax</strong></div>}<div className="compact-title"><span>Scheduled departures</span><strong>{scheduled} / week</strong></div><div className="cabin-summary">{CABIN_CLASSES.map(c=><span key={c.id}>{c.label}: {num(market.reduce((n,d)=>n+d.expectedByClass[c.id],0))}</span>)}</div><small>Weekly cabin demand · synthetic route estimate, not actual bookings.</small></div>
 <div className="homebase-summary"><strong>Configured one-way fares · USD</strong><div className="planner-stats">{FARE_CLASSES.map((k,i)=><span key={k}><small>{["Y","W","J","F"][i]}</small><strong>{mixed.includes(k)?"Mixed":currency(fares[k])}</strong></span>)}</div><small>{mixed.length?"Mixed class fares use reference prices for this single-cabin estimate. ":""}Prices are read-only here. Save a schedule, then open its Manage / Prices tab to edit fares.</small></div>
 <h3>Plan flights</h3><button className={effectiveMode==="auto"?"primary":""} onClick={()=>switchMode("auto")}>Automatic recommendation</button><div className="planner-directions"><button className={effectiveMode==="frequency"?"primary":""} onClick={()=>switchMode("frequency")}>Choose frequency</button><button className={effectiveMode==="aircraft"?"primary":""} onClick={()=>switchMode("aircraft")}>Choose aircraft</button></div>{scheduled>0&&<button className={effectiveMode==="schedule"?"primary":""} onClick={()=>switchMode("schedule")}>Use existing weekly schedule</button>}
 {effectiveMode==="frequency"&&<label>Flights per day · one direction<input type="number" min="1" max="12" inputMode="numeric" value={frequency} onChange={e=>{setFrequency(Math.max(1,Math.min(12,Math.floor(Number(e.target.value)||1))));setSelected("");}}/></label>}
 <label className="airport-check"><input type="checkbox" checked={onlyOwned} onChange={e=>{setOnlyOwned(e.target.checked);setSelected("");}}/> Owned aircraft only</label>
 <div className="planner-directions"><button className={!optimize?"primary":""} onClick={()=>setOptimize(false)}>Airline standard</button><button className={optimize?"primary":""} onClick={()=>setOptimize(true)}>Optimize for route</button></div>
 {model&&current&&activeCabin?<><label>Aircraft<select value={model.id} onChange={e=>setSelected(e.target.value)}>{models.map(m=><option key={m.id} value={m.id}>{m.model} · {owned.has(m.id)?"Owned":"Market"}</option>)}</select></label>{!optimize&&<label>Cabin<select value={current.key} onChange={e=>setChoice(old=>({...old,[model.id]:e.target.value}))}>{cabinChoices(model).map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label>}<div className="homebase-summary"><strong>{optimize?(sameCabin(activeCabin,cabinChoices(model)[0].cabin)?"Airline standard remains best":"Suggested route cabin"):current.label}</strong><div className="cabin-summary">{CABIN_CLASSES.map(c=><span key={c.id}>{c.label}: {activeCabin[c.id].count}</span>)}</div>{order&&<small>Indicative new aircraft price incl. cabin · {currency(order.total)} (default equipment)</small>}{comparison&&scenario&&<div className="compact-title"><span>Weekly operating result vs standard · same frequency</span><strong>{currency(scenario.net-comparison.net)}</strong></div>}<small>{optimize?"Planning only. A recommendation does not change installed cabins or purchase aircraft.":"Airline standard is established in the aircraft order. Other cabins are planning alternatives."}</small></div>{onApplyType&&owned.has(model.id)&&!!result?.departures&&<button onClick={()=>onApplyType(model.id)}>Use this type in flight editor</button>}
 {result&&<div className="homebase-summary"><div className="compact-title"><strong>{effectiveMode==="aircraft"||effectiveMode==="auto"?"Suggested frequency":model.model+" · directional plan"}</strong><strong>{effectiveMode==="aircraft"||effectiveMode==="auto"?frequencySuggestion?.frequency+" / day":result.departures+" flights"}</strong></div><small>{result.seatsPerFlight} seats per flight · {result.departures} departures/week</small><div className="planner-stats"><span><small>Expected bookings</small><strong>{num(result.booked)}</strong></span><span><small>Offered seats</small><strong>{num(result.seats)}</strong></span><span><small>Load factor</small><strong>{pct(result.loadFactor)}</strong></span><span><small>Market not captured</small><strong>{num(result.unserved)}</strong></span></div><div style={{height:10,borderRadius:6,background:"rgba(128,128,128,.18)",overflow:"hidden"}}><div style={{height:"100%",width:pct(result.loadFactor??0),background:"var(--accent,#4285bc)"}}/></div><div className="compact-title"><span>Estimated operating result / week</span><strong>{currency(result.net)}</strong></div><small>{pct(result.coverage)} demand covered · scenario assumes this cabin on every departure.</small><details><summary>Bookings by cabin</summary>{CABIN_CLASSES.map(c=><div key={c.id} className="compact-title"><span>{c.label}</span><small>{num(result.bookedByClass[c.id])} / {num(activeCabin[c.id].count*result.departures)} seats per week</small></div>)}</details>{(effectiveMode==="aircraft"||effectiveMode==="auto")&&frequencySuggestion?.frequency===0&&<p>No profitable daily service in the evaluated scenarios. Keep the route open for planning.</p>}</div>}
 {pair&&<div className="homebase-summary"><strong>Round-trip planning · both directions</strong><div className="compact-title"><span>Estimated weekly operating result</span><strong>{currency(pair.net)}</strong></div><div className="compact-title"><span>Round-trip cycle incl. both turnarounds</span><strong>{(pair.cycleMinutes/60).toFixed(1)} h</strong></div><div className="compact-title"><span>Minimum aircraft for this daily frequency</span><strong>{pair.fleetFloor??"—"}</strong></div><small>Evenly repeated daily service; minimum theoretical fleet, not a check of available tails, actual departure times, or gate access.</small>{pair.net<0&&<small className="error">This round-trip scenario is forecast to lose money.</small>}</div>}
 {effectiveMode!=="aircraft"&&ranked.length>0&&<><h3>Recommended aircraft</h3>{ranked.slice(0,3).map((x,i)=><button key={x.model.id} className={"homebase-summary "+(model.id===x.model.id?"selected":"")} onClick={()=>setSelected(x.model.id)}><div className="compact-title"><strong>{i+1}. {x.model.model}</strong><strong>{currency(x.plan.result.net)}/wk</strong></div><small>{(x.plan.result.outbound??x.plan.result).seatsPerFlight} seats · {pct((x.plan.result.outbound??x.plan.result).loadFactor)} directional load · {pct(x.plan.result.coverage)} demand covered · {owned.has(x.model.id)?"Owned":"Market"}</small></button>)}<small>{optimize?"Layout search covers the four leading standard scenarios and any selected aircraft. Best of evaluated layouts, not an exhaustive optimum. ":"All range-compatible models compared with saved cabins. "}Ranked by estimated operating result; daily hub scenarios include both directions. Acquisition price is separate; actual availability not checked.</small></>}
 {(effectiveMode==="aircraft"||effectiveMode==="auto")&&result&&<small>Compares 0–12 daily departures and recommends the highest estimated operating result without adding flights that carry no extra passengers. A less-than-daily timetable is not optimized yet.</small>}
 </>:<p className="hint">No aircraft with a known sufficient reference range. Disable Owned only to see market options.</p>}
 <details><summary>Daily breakdown</summary>{market.map((d,i)=>{const x=result?.days[i];return <div key={d.at} className="compact-title"><span>{new Date(d.at).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"})}</span><small>{num(d.expected)} market · {x?.booked??0} expected bookings · {x?.departures??d.scheduled} flights</small></div>})}</details>
 <small>Estimated future demand, not actual reservations. This is a read-only demand estimate. Aircraft choices are only applied when explicitly chosen in the flight editor and saved. Frequency suggestions do not create flights. Actual gate availability, rotations and published booking locks still apply.</small>
 </section>;
}
