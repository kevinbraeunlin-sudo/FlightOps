import React,{useEffect,useMemo,useRef,useState} from "react";
import {searchAirportsAsync,airportDetailsAsync} from "./airportClient.js";
import {readInfrastructure} from "./infrastructureClient.js";
import {labView,DAY_START,DAY_END,MIN} from "./munichDayLab.js";
import {getAircraft} from "./aircraft.js";
import {groundOccupancy} from "./groundOccupancy.js";
import {flightStatus} from "./dispatcher.js";
import MunichDayMap from "./MunichDayMap";
const hm=(t:number)=>new Date(t).toISOString().slice(11,16)+"Z";
export default function MunichDayLab(){
 const worker=useRef<Worker|null>(null),pending=useRef(false),generation=useRef(0),last=useRef(0),desired=useRef(DAY_START);
 const [session,setSession]=useState<any>(null),[dispatch,setDispatch]=useState<any>(null),[report,setReport]=useState<any>(null),[at,setAt]=useState(DAY_START),[running,setRunning]=useState(false),[rate,setRate]=useState(10),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[change,setChange]=useState(true),[selected,setSelected]=useState<number|null>(null),[board,setBoard]=useState("active");
 const stop=()=>{generation.current++;worker.current?.terminate();worker.current=null;pending.current=false;setRunning(false);setBusy(false);};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();},[]);
 const reset=()=>{stop();setSession(null);setDispatch(null);setReport(null);setAt(DAY_START);desired.current=DAY_START;setSelected(null);setMessage("");setError("");};
 const start=async()=>{reset();const token=generation.current;setBusy(true);setMessage("Loading Munich airport geometry…");try{
  const result=await searchAirportsAsync("EDDM",{},10),airport=result.airports.find((a:any)=>a.icao==="EDDM"||a.ident==="EDDM");if(!airport)throw Error("Munich not found");
  const [detail,cached]=await Promise.all([airportDetailsAsync(airport.id),readInfrastructure(airport)]);if(token!==generation.current)return;if(!detail?.runways?.length)throw Error("Munich runway catalogue unavailable");
  const w=new Worker(new URL("./munichDayWorker.js",import.meta.url),{type:"module"});worker.current=w;pending.current=true;
  w.onmessage=({data:m})=>{if(token!==generation.current)return;if(m.progress){setMessage(m.progress);return;}pending.current=false;setBusy(false);setMessage("");if(!m.ok){setError(m.error);setRunning(false);return;}if(m.scenario)setSession({scenario:m.scenario,ground:m.ground});setDispatch(m.dispatch);setReport(m.report);setAt(old=>Math.max(old,m.dispatch.cursor));desired.current=Math.max(desired.current,m.dispatch.cursor);last.current=performance.now();};
  w.onerror=e=>{if(token!==generation.current)return;pending.current=false;setBusy(false);setRunning(false);setError(e.message||"Munich test worker failed");};
  w.postMessage({type:"init",airport,runways:detail.runways,cached:cached.data,baseURL:new URL(import.meta.env.BASE_URL,document.baseURI).href,change});
 }catch(e){if(token===generation.current){setError(String(e));setBusy(false);setMessage("");}}};
 const step=(target:number)=>{if(!worker.current||pending.current||!dispatch)return;pending.current=true;setBusy(true);worker.current.postMessage({type:"step",target:Math.min(DAY_END,target)});};
 useEffect(()=>{if(!running||!dispatch)return;last.current=performance.now();const timer=window.setInterval(()=>{
  const now=performance.now(),dt=Math.min(.5,(now-last.current)/1000);last.current=now;
  if(pending.current)return;
  desired.current=Math.min(DAY_END,desired.current+dt*rate*1000);
  const next=Math.floor(desired.current/MIN)*MIN;
  if(next>dispatch.cursor){step(next);return;}
  setAt(Math.min(desired.current,dispatch.cursor+MIN-1));
  if(desired.current>=DAY_END)setRunning(false);
 },200);return()=>window.clearInterval(timer);},[running,dispatch,rate]);
 const v=useMemo(()=>session&&dispatch?labView(session.scenario,dispatch,Math.min(at,dispatch.cursor+MIN-1)):null,[session,dispatch,at]);
 const markers=useMemo(()=>{if(!v||!session)return [];const home=session.scenario.profile.homebase;return v.markers.filter((m:any)=>Math.abs(m.lat-home.lat)<.16&&Math.abs(m.lng-home.lng)<.25).map((m:any)=>({...m,modelId:session.scenario.profile.fleet.find((a:any)=>a.id===m.id)?.modelId}));},[v,session]);
 const traffic=useMemo(()=>v&&session?groundOccupancy(markers,{[session.scenario.profile.homebase.id]:session.ground},v.at):null,[v,markers,session]);
 const selectedMarker=markers.find((m:any)=>m.id===selected),selectedTail=v?.tails.find((t:any)=>t.id===selected);
 const flow=v?.flowPlans?.[0],flowCode=flow?.switchAt!=null&&at>=flow.switchAt?flow.candidate:flow?.active;
 const exportReport=()=>{if(!session||!dispatch)return;const data={version:"0.0.6c.7",fictional:true,at:dispatch.cursor,report,flows:dispatch.flowPlans,flights:dispatch.flights.map((f:any)=>({routeId:f.routeId,carrier:session.scenario.carriers[session.scenario.assignments[f.routeId]],number:f.number,model:session.scenario.profile.fleet.find((a:any)=>a.id===session.scenario.assignments[f.routeId])?.modelId,scheduled:f.scheduled,departure:f.departure,arrival:f.arrival,aircraftId:f.aircraftId,reason:f.reason,runwayPlan:f.runwayPlan,taxiOutObservation:f.taxiOutObservation,taxiOut:f.groundDeparture?.durationMs,taxiIn:f.groundArrival?.durationMs,taxiRouteOut:f.groundDeparture?.taxiRoute?.status,taxiRouteIn:f.groundArrival?.taxiRoute?.status}))};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="FlightOps-Munich-test-report.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section className="traffic-lab munich-day"><h3>Munich · full-day operations test</h3><small>Separate fictional Airbus-only schedule. Real mapped Munich geometry and production dispatcher. Remote stations are simplified (no remote taxi/runway simulation). No airline purchases or save edits. Leaving Developer closes this temporary test.</small>
 {!session&&<><label><input type="checkbox" checked={change} disabled={busy} onChange={e=>setChange(e.target.checked)}/> Scripted wind change 08 → 26 at 13:00Z (not live weather)</label><button className="primary" disabled={busy} onClick={start}>Start Munich test day</button></>}
 {busy&&message&&<small role="status">{message}</small>}{error&&<p role="alert" className="error">{error}</p>}
 {session&&dispatch&&<><div className="compact-title"><strong>{hm(at)} · {new Date(at).toISOString().slice(0,10)}</strong><small>{session.scenario.profile.fleet.length} aircraft · {session.scenario.profile.routes.length} scheduled movements · {flowCode?"Flow "+flowCode:"Flow pending"}</small></div>
 {flow?.switchAt!=null&&at<flow.switchAt&&<small>Next flow {flow.candidate} · {hm(flow.switchAt)}</small>}{flow?.candidate&&flow.switchAt==null&&<small>Monitoring wind for flow {flow.candidate}</small>}
 <div className="traffic-lab-controls"><button onClick={()=>{desired.current=Math.max(at,dispatch.cursor);setRunning(!running);}} disabled={at>=DAY_END||busy&&!running}>{running?"Pause":"Play"}</button><select aria-label="Test day speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10,30,60,120].map(n=><option key={n} value={n}>{n}×</option>)}</select><button disabled={busy} onClick={()=>{setRunning(false);step(dispatch.cursor+15*MIN);}}>+15 min</button><button disabled={busy} onClick={()=>{setRunning(false);step(dispatch.cursor+60*MIN);}}>+1 h</button><button onClick={reset}>End test</button></div>
 {busy&&!message&&<small>Calculating next checkpoint…</small>}
 <div className="ops-kpis">{[[report?.assigned||0,"Dispatched"],[report?.arrived||0,"Arrived"],[report?.waiting||0,"Waiting"],[report?.cancelled||0,"Cancelled"],[traffic?.aircraft.length||0,"Moving on ground"],[traffic?.conflicts.length||0,"Potential conflicts"],[report?.mappedOut||0,"Mapped departures"],[report?.mappedIn||0,"Mapped arrivals"]].map(([n,label])=><div key={String(label)}><strong>{n}</strong><small>{label}</small></div>)}</div>
 <MunichDayMap airport={session.scenario.profile.homebase} ground={session.ground} markers={markers} selected={selected} onSelect={setSelected}/>
 <label>Aircraft<select value={selected??""} onChange={e=>setSelected(e.target.value?Number(e.target.value):null)}><option value="">Select aircraft</option>{session.scenario.profile.fleet.map((a:any)=><option key={a.id} value={a.id}>{session.scenario.carriers[a.id]} · {getAircraft(a.modelId)?.icao} · {a.registration}</option>)}</select></label>
 {selectedTail&&<div className="compact-title"><strong>{session.scenario.carriers[selectedTail.id]} · {getAircraft(selectedTail.aircraft.modelId)?.name}</strong><small>{selectedMarker?.phase||selectedTail.status} · {selectedMarker?Math.round(selectedMarker.groundSpeedKt)+" kt · "+(selectedMarker.runway||selectedMarker.standLabel||""):"Outside map / no mapped position"}</small>{selectedTail.last&&<small>{selectedTail.last.origin.iata} → {selectedTail.last.destination.iata} · {hm(selectedTail.last.departure)}–{hm(selectedTail.last.arrival)}</small>}</div>}
 <small>Peak sampled moving {report?.peak?.moving||0} · potential conflicts {report?.peak?.conflicts||0} · unlocated {report?.peak?.unlocated||0}. Samples at minute checkpoints, not a continuous safety proof.</small>
 <label>Flight list<select value={board} onChange={e=>setBoard(e.target.value)}>{["active","issues","all"].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
 <div className="munich-test-flights">{session.scenario.profile.routes.filter((r:any)=>{const f=dispatch.flights.find((x:any)=>x.routeId===r.id);return board==="all"||board==="issues"&&f&&f.aircraftId==null||board==="active"&&f&&f.aircraftId!=null&&f.arrival>at;}).map((r:any)=>{const f=dispatch.flights.find((x:any)=>x.routeId===r.id),id=session.scenario.assignments[r.id];return <button key={r.id} onClick={()=>setSelected(id)}><strong>{session.scenario.carriers[id]}{r.flightNumber} · {getAircraft(r.modelIds[0])?.icao}</strong><small>{r.origin.iata}–{r.destination.iata} · {r.departure}Z · {f?flightStatus(f,at):"Planned"}</small>{f?.reason&&<small className="ops-warn">{f.reason}</small>}</button>;})}</div>
 <button onClick={exportReport}>Export test report (JSON)</button></>}
 </section>;
}
