import React,{useEffect,useMemo,useRef,useState} from "react";
import {searchAirportsAsync,airportDetailsAsync,airportDetailsByIcaosAsync} from "./airportClient.js";
import {readInfrastructure} from "./infrastructureClient.js";
import {DAY_START,DAY_END,MIN,labDestinationIcaos} from "./airportLabScenario.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
import {liveLabMarkers,liveLabReport} from "./progressiveLiveLab.js";
import {observeFootprints} from "./footprintObservation.js";
import ProgressiveLifecyclePanel from "./ProgressiveLifecyclePanel";
import MunichDayMap from "./MunichDayMap";
const hm=(t:number)=>new Date(t).toISOString().slice(11,19)+"Z";
export default function MunichDayLab(){
 const worker=useRef<Worker|null>(null),pending=useRef(false),generation=useRef(0),last=useRef(0),desired=useRef(DAY_START);
 const [runwayCondition,setRunwayCondition]=useState("Dry");
 const [density,setDensity]=useState(3),[airportCode,setAirportCode]=useState("EDDM"),[change,setChange]=useState(true);
 const [session,setSession]=useState<any>(null),[lifecycle,setLifecycle]=useState<any>(null),[running,setRunning]=useState(false),[rate,setRate]=useState(10),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[selected,setSelected]=useState<number|null>(null);
 const stuttgart=airportCode==="EDDS",airportName=stuttgart?"Stuttgart":"Munich",cursor=lifecycle?.cursor??DAY_START;
 const stop=()=>{generation.current++;worker.current?.terminate();worker.current=null;pending.current=false;setRunning(false);setBusy(false);};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();},[]);
 const reset=()=>{stop();setSession(null);setLifecycle(null);desired.current=DAY_START;setSelected(null);setMessage("");setError("");};
 const start=async()=>{reset();const token=generation.current;setBusy(true);setMessage("Loading "+airportName+" airport geometry…");try{
  const result=await searchAirportsAsync(airportCode,{},10),airport=result.airports.find((a:any)=>a.icao===airportCode||a.ident===airportCode);if(!airport)throw Error(airportName+" not found");
  const [detail,cached,arrivalCatalog]=await Promise.all([airportDetailsAsync(airport.id),readInfrastructure(airport),airportDetailsByIcaosAsync(labDestinationIcaos).catch(()=>({}))]);if(token!==generation.current)return;if(!detail?.runways?.length)throw Error(airportName+" runway catalogue unavailable");
  const w=new Worker(new URL("./munichDayWorker.js",import.meta.url),{type:"module"});worker.current=w;pending.current=true;
  const fail=(reason:string)=>{pending.current=false;setBusy(false);setRunning(false);setMessage("");setError(reason);w.terminate();worker.current=null;};
  w.onmessage=({data:m})=>{if(token!==generation.current)return;if(m.progress){setMessage(m.progress);return;}if(!m.ok){fail(m.error);return;}pending.current=false;setBusy(false);setMessage("");if(m.scenario)setSession({scenario:m.scenario,ground:m.ground,runways:detail.runways});setLifecycle(m.lifecycle);desired.current=Math.max(desired.current,m.lifecycle.cursor);last.current=performance.now();};
  w.onerror=e=>{if(token===generation.current)fail(e.message||"Airport test worker failed");};
  w.postMessage({type:"init",airport,runways:detail.runways,cached:cached.data,arrivalCatalog,baseURL:new URL(import.meta.env.BASE_URL,document.baseURI).href,change,density,airportCode,runwayCondition});
 }catch(e){if(token===generation.current){stop();setError(String(e));setMessage("");}}};
 const step=(target:number)=>{if(!worker.current||pending.current||!session||error)return;pending.current=true;setBusy(true);worker.current.postMessage({type:"step",target:Math.min(DAY_END,target)});};
 useEffect(()=>{if(!running||!session||error)return;last.current=performance.now();const timer=window.setInterval(()=>{
  const now=performance.now(),dt=Math.min(.5,(now-last.current)/1000);last.current=now;if(pending.current)return;
  desired.current=Math.min(DAY_END,desired.current+dt*rate*1000);
  const next=Math.floor(desired.current/LIVE_STEP_MS)*LIVE_STEP_MS;
  if(next>cursor){step(next);return;}if(cursor>=DAY_END)setRunning(false);
 },200);return()=>window.clearInterval(timer);},[running,session,cursor,rate,error]);
 const markers=useMemo(()=>session&&lifecycle?liveLabMarkers(lifecycle,session.scenario):[],[session,lifecycle]);
 const report=useMemo(()=>session&&lifecycle?liveLabReport(lifecycle,session.scenario):null,[session,lifecycle]);
 const footprint=useMemo(()=>session?observeFootprints(markers,session.scenario.profile.homebase):null,[markers,session]);
 const jump=(delta:number)=>{setRunning(false);desired.current=cursor;step(cursor+delta);};
 const exportReport=()=>{if(!session||!lifecycle)return;const data={version:"0.0.6c.35",mode:"live",groundControl:"live-afc+tower",airControl:"tower-landing-iii+braking-v1",runwayCondition:session.scenario.runwayCondition??"Dry",arrivalGround:"taxi-in-i+early-stand",airport:session.scenario.profile.homebase.icao,fictional:true,density:session.scenario.density,at:cursor,selectedAircraftId:selected,footprintObservation:footprint,poeLiveReport:report,poeLifecyclePreview:lifecycle,error};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="FlightOps-"+session.scenario.profile.homebase.icao+"-test-report.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section className="traffic-lab munich-day"><h3>{airportName} · POE operations test</h3><small>Fictional Airbus-only traffic on real mapped geometry. Live Ground, Tower and Departure III: pushback, taxi-out, runway queue, line-up, takeoff and route-directed climb. Shared waypoint contract supports synthetic fixtures; editor and procedures pending. Center II and Approach II: automatic terminal guidance and actual Tower touchdown/rollout and mapped local exit, live taxi-in and actual on-block; no save changes.</small>
 {!session&&<><label>Test airport<select value={airportCode} disabled={busy} onChange={e=>{reset();setAirportCode(e.target.value);}}><option value="EDDM">Munich · EDDM</option><option value="EDDS">Stuttgart · EDDS</option></select></label>
 <label>Traffic density<select value={density} disabled={busy} onChange={e=>setDensity(Number(e.target.value))}><option value={3}>3× stress test · {stuttgart?"36 aircraft / 108 planned movements":"102 aircraft / 264 planned movements"}</option><option value={1}>1× baseline · {stuttgart?"12 aircraft / 36 planned movements":"34 aircraft / 88 planned movements"}</option></select></label>
 <label>Runway condition<select value={runwayCondition} disabled={busy} onChange={e=>setRunwayCondition(e.target.value)}>{["Dry","Wet","Snow"].map(c=><option key={c} value={c}>{c}</option>)}</select></label><label><input type="checkbox" checked={change} disabled={busy} onChange={e=>setChange(e.target.checked)}/> Scripted wind change {stuttgart?"07 → 25":"08 → 26"} at 13:00Z (not live weather)</label><button className="primary" disabled={busy} onClick={start}>Start {airportName} test day</button></>}
 {busy&&message&&<small role="status">{message}</small>}{error&&<p role="alert" className="error">{error}</p>}
 {session&&lifecycle&&report&&<><div className="compact-title"><strong>{hm(cursor)} · {new Date(cursor).toISOString().slice(0,10)}</strong><small>{session.scenario.profile.fleet.length} aircraft · {session.scenario.profile.routes.length} scheduled movements · {session.scenario.runwayCondition??"Dry"} runway · POE live Ground + Tower + Departure III + Center II + Approach II + Landing III + Taxi-in I</small></div>
 <div className="traffic-lab-controls"><button onClick={()=>{desired.current=cursor;setRunning(!running);}} disabled={!!error||cursor>=DAY_END||busy&&!running}>{running?"Pause":"Play"}</button><select aria-label="Test day speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10,30,60,120].map(n=><option key={n} value={n}>{n}×</option>)}</select><button disabled={busy||!!error||cursor>=DAY_END} onClick={()=>jump(15*MIN)}>+15 min</button><button disabled={busy||!!error||cursor>=DAY_END} onClick={()=>jump(60*MIN)}>+1 h</button><button onClick={reset}>End test</button></div>
 {busy&&!message&&<small>Calculating next checkpoint…</small>}
 <MunichDayMap airport={session.scenario.profile.homebase} ground={session.ground} runways={session.runways} markers={markers} selected={selected} onSelect={setSelected} initialFootprints={true}/>
 <small>{report.moving} moving · {report.waiting} aircraft holds · {report.crossingYields} giving way · {report.holding} at runway protection · {report.blocked} blocked · {report.unlocated} unlocated</small>
 {error&&<small>Map frozen at last accepted checkpoint. End test to restart.</small>}
 <small>Runway crossing: {report.tower.crossingWaiting} waiting · {report.tower.crossingActive} active · {report.tower.crossingCompleted} completed</small>
 <small>Tower: {report.holding} queued · {report.tower.lineup} lining up · {report.tower.linedUp} lined up · {report.tower.wakeWaiting} wake holds · {report.tower.takeoff} takeoff · {report.tower.airborne} airborne · {report.tower.handoffs} handed off</small>
 <small>Departure III: {report.departure.active} climbing · {report.departure.completed} initial climbs complete · {report.departure.restricted} restricted · {report.departure.unresolved} unresolved predictions · {report.departure.centerPending} awaiting Center</small>
 <small>Center II: {report.center.climb} climbing · {report.center.cruise} cruising · {report.center.descent} descending · {report.center.approachPending} awaiting Approach · {report.center.highEntries} high entries · {report.center.restricted} restricted · {report.center.unresolved} unresolved predictions · {report.center.actualConflicts} separation-loss aircraft</small>
 <small>Approach II: {report.approach.entry} entry · {report.approach.downwind} downwind · {report.approach.base} base · {report.approach.final} final · {report.approach.holding} holding · {report.approach.restricted} restricted · {report.approach.loss} sampled spacing loss · {report.approach.unavailable} unavailable · {report.approach.unresolved} unresolved · {report.approach.towerPending} awaiting Tower landing</small>
 <small>Tower landing: {report.landing.final} final · {report.landing.roll} rollout · {report.landing.on} actual ON · {report.landing.exiting} exiting · {report.landing.vacated} vacated · {report.landing.awaitingExit} awaiting exit · {report.landing.goAround} go-around · {report.landing.unresolved} unresolved · {report.landing.longRollout} long rollout · {report.landing.expedite} expedite</small>
 <small>Ground arrival: {report.taxiIn.active} taxiing in · {report.taxiIn.waitingStand} awaiting stand/route · {report.taxiIn.onBlock} actual IN</small>
 <small>Arrival gates: {report.arrivalStands.reserved} reserved · {report.arrivalStands.pending} pending · {report.arrivalStands.occupied} completed assignments</small>
 {report.tower.active.length>0&&<small>Runway owners: {report.tower.active.map((o:any)=>o.runway+" #"+o.id+" "+o.stage).join(" · ")}</small>}
 <small>Ground recovery: {report.recovery.priority} priority releases · {report.recovery.reroutes} mapped detours</small>
 {report.cycles.length>0&&<small>Unresolved wait cycles (no verified recovery yet): {report.cycles.map((c:any)=>c.join(" ↔ ")).join("; ")}</small>}
 <ProgressiveLifecyclePanel state={lifecycle} scenario={session.scenario} selected={selected} onSelect={setSelected}/>
 <details><summary>Ground diagnostics</summary><small>{report.slow} below 1 kt · {report.idle} stopped without blocker · {report.runwayIntrusions} runway intrusions. Actual POE positions at 1-second checkpoints.</small>{footprint&&<small>Current snapshot: {footprint.checked} aircraft checked · {footprint.movingPairs} moving/occupied overlaps · {footprint.parkedPairs} parked-only overlaps · {footprint.unknown} unknown. Conservative envelopes, not collision proof.</small>}</details>
 <button onClick={exportReport}>Export test report (JSON)</button></>}
 </section>;
}
