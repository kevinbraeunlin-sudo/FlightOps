import React,{useEffect,useMemo,useState} from "react";
import {multipleLineupPlan,multipleLineupFrame,lineupLabInput,runMultipleLineupChecks,LINEUP_LAYOUTS,runLineupGeometryChecks} from "./multipleLineup.js";
import {queueLabRequests,planDepartureQueue,departureQueueFrame,runQueueChecks} from "./departureQueue.js";
const clock=(s:number)=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
export default function DepartureQueueLab(){
 const [count,setCount]=useState(6),[at,setAt]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(10),[checks,setChecks]=useState<ReturnType<typeof runQueueChecks>|null>(null);
 const [layout,setLayout]=useState("spaced"),[geometryChecks,setGeometryChecks]=useState<ReturnType<typeof runLineupGeometryChecks>|null>(null);
 const spec=LINEUP_LAYOUTS.find(x=>x.id===layout)!;
 const [multiple,setMultiple]=useState(true),[landing,setLanding]=useState(false),[lineupChecks,setLineupChecks]=useState<ReturnType<typeof runMultipleLineupChecks>|null>(null);
 const arrivals=useMemo(()=>landing?[{runway:spec.runway,start:230,end:310}]:[],[landing,spec.runway]);
 const plan=useMemo(()=>multipleLineupPlan(lineupLabInput(queueLabRequests(count),layout),{allowMultiple:multiple,arrivals}),[count,multiple,arrivals,layout]),end=plan[plan.length-1].end,frame=useMemo(()=>multipleLineupFrame(plan,at,arrivals),[plan,at,arrivals]);
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;setAt(t=>Math.min(end,t+dt*rate));},100);return()=>window.clearInterval(timer);},[running,rate,end]);
 useEffect(()=>{if(at>=end)setRunning(false);},[at,end]);
 const current=frame.active[0],next=frame.rows.find(r=>r.status!=="Departed"&&r.status!=="Takeoff"),reset=()=>{setRunning(false);setAt(0);};
 return <details className="traffic-lab"><summary><strong>Departure queue test lab</strong></summary>
 <small>Schematic queue state (not physical motion). Separate line-up and takeoff reservations; up to two aircraft only with verified, separated turn envelopes and sufficient example takeoff distance. 3 NM from simulated liftoff at estimated 180 kt and additional example heavy-aircraft time buffers are game placeholders, not actual wake separation. No change to your airline.</small>
 <label>Runway layout<select value={layout} onChange={e=>{reset();setLayout(e.target.value);}}>{LINEUP_LAYOUTS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label><small>{spec.description}</small>
 <label><input type="checkbox" checked={multiple} onChange={e=>{reset();setMultiple(e.target.checked);}}/> Allow multiple line-ups</label><label><input type="checkbox" checked={landing} onChange={e=>{reset();setLanding(e.target.checked);}}/> Simulate arrival blocking runway (3:50–5:10)</label>
 <label>Aircraft<select value={count} onChange={e=>{reset();setCount(Number(e.target.value));}}>{[6,24,100].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
 <div className="traffic-lab-controls"><button onClick={()=>{if(running)setRunning(false);else{if(at>=end)setAt(0);setRunning(true);}}}>{running?"Pause":"Play"}</button><button onClick={reset}>Reset</button><button onClick={()=>{setRunning(false);setAt(Math.min(end,60));}}>Queue checkpoint</button><select aria-label="Queue playback speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10,60].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Test time · {clock(at)} / {clock(end)}<input type="range" min={0} max={end} step={1} value={at} onChange={e=>{setRunning(false);setAt(Number(e.target.value));}}/></label>
 <div className="queue-runway"><strong>RWY {spec.runway} · {frame.landing.length?"Arrival reserved":current?"Takeoff":frame.lined.length?"Line-up":"Clear"}</strong><small>{current?"T"+current.id+" · "+current.model+" · "+current.entry+" · release "+clock(current.end):next?"Next slot "+clock(next.start):"All departures complete"}</small>{frame.lined.map(r=><small key={r.id}>T{r.id} · {r.model} · {r.entry} · {r.status} · takeoff slot {clock(r.start)}</small>)}</div>
 <div className="queue-entries">{spec.entries.map(e=>{const waiting=frame.holding.filter(r=>r.entry===e);return <div key={e}><strong>{e} · {waiting.length}</strong>{waiting.slice(0,4).map(r=><small key={r.id}>#{r.order} T{r.id} · {r.model}</small>)}{waiting.length>4&&<small>+{waiting.length-4} more</small>}{!waiting.length&&<small>No waiting aircraft</small>}</div>;})}</div>
 <small>{frame.holding.length} holding short · {frame.onRunway.length} on runway · {frame.departed}/{count} departed · {frame.violations} invalid overlaps</small>
 <strong>Next departures</strong>{frame.rows.filter(r=>r.status!=="Departed").slice(0,6).map(r=><small key={r.id}>#{r.order} · T{r.id} · {r.entry} · {r.status} · slot {clock(r.start)} · wait {clock(r.waited)}{r.status==="Holding"&&r.lineupReason?" · "+r.lineupReason:""}</small>)}
 <button onClick={()=>{setRunning(false);setLineupChecks(runMultipleLineupChecks(queueLabRequests));}}>Run multiple line-up checks</button>
 {lineupChecks&&<div aria-live="polite"><strong>{lineupChecks.filter(c=>c.passed).length}/{lineupChecks.length} multiple line-up scenarios passed</strong>{lineupChecks.map(c=><small key={c.count} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.count} aircraft · max {c.maxOnRunway} on runway · {c.violations} invalid overlaps</small>)}</div>}
 <button onClick={()=>{setRunning(false);setGeometryChecks(runLineupGeometryChecks(queueLabRequests));}}>Run entry geometry checks</button>
 {geometryChecks&&<div aria-live="polite"><strong>{geometryChecks.filter(c=>c.passed).length}/{geometryChecks.length} geometry scenarios passed</strong>{geometryChecks.map(c=><small key={c.id} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.label} · max {c.maxOnRunway} on runway · {c.violations} invalid overlaps</small>)}</div>}
 <button onClick={()=>{setRunning(false);setChecks(runQueueChecks());}}>Run original queue checks</button>
 {checks&&<div aria-live="polite"><strong>{checks.filter(c=>c.passed).length}/{checks.length} queue scenarios passed</strong>{checks.map(c=><small key={c.count} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.count} aircraft · {c.violations} overlaps · longest planned wait {clock(c.maxWait)}</small>)}</div>}
 </details>;
}
