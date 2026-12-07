import React,{useEffect,useMemo,useState} from "react";
import {queueLabRequests,planDepartureQueue,departureQueueFrame,runQueueChecks} from "./departureQueue.js";
const clock=(s:number)=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
export default function DepartureQueueLab(){
 const [count,setCount]=useState(6),[at,setAt]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(10),[checks,setChecks]=useState<ReturnType<typeof runQueueChecks>|null>(null);
 const plan=useMemo(()=>planDepartureQueue(queueLabRequests(count)),[count]),end=plan[plan.length-1].end,frame=useMemo(()=>departureQueueFrame(plan,at),[plan,at]);
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;setAt(t=>Math.min(end,t+dt*rate));},100);return()=>window.clearInterval(timer);},[running,rate,end]);
 useEffect(()=>{if(at>=end)setRunning(false);},[at,end]);
 const current=frame.active[0],next=frame.rows.find(r=>r.status==="Holding"||r.status==="Approaching"),reset=()=>{setRunning(false);setAt(0);};
 return <details className="traffic-lab"><summary><strong>Departure queue test lab</strong></summary>
 <small>Fictional 08L with three entries, schematic queue state (not physical motion). Only one runway reservation at a time; all durations and the 10-second buffer are game placeholders. No change to your airline.</small>
 <label>Aircraft<select value={count} onChange={e=>{reset();setCount(Number(e.target.value));}}>{[6,24,100].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
 <div className="traffic-lab-controls"><button onClick={()=>{if(running)setRunning(false);else{if(at>=end)setAt(0);setRunning(true);}}}>{running?"Pause":"Play"}</button><button onClick={reset}>Reset</button><button onClick={()=>{setRunning(false);setAt(Math.min(end,60));}}>Queue checkpoint</button><select aria-label="Queue playback speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10,60].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Test time · {clock(at)} / {clock(end)}<input type="range" min={0} max={end} step={1} value={at} onChange={e=>{setRunning(false);setAt(Number(e.target.value));}}/></label>
 <div className="queue-runway"><strong>RWY 08L · {current?"Occupied":"Clear"}</strong><small>{current?"T"+current.id+" · "+current.model+" · "+current.entry+" · release "+clock(current.end):next?"Next slot "+clock(next.start):"All departures complete"}</small></div>
 <div className="queue-entries">{["A1","A2","A3"].map(e=>{const waiting=frame.holding.filter(r=>r.entry===e);return <div key={e}><strong>{e} · {waiting.length}</strong>{waiting.slice(0,4).map(r=><small key={r.id}>#{r.order} T{r.id} · {r.model}</small>)}{waiting.length>4&&<small>+{waiting.length-4} more</small>}{!waiting.length&&<small>No waiting aircraft</small>}</div>;})}</div>
 <small>{frame.holding.length} holding · {frame.departed}/{count} departed · {frame.violations} runway overlaps</small>
 <strong>Next departures</strong>{frame.rows.filter(r=>r.status!=="Departed").slice(0,6).map(r=><small key={r.id}>#{r.order} · T{r.id} · {r.entry} · {r.status} · slot {clock(r.start)} · wait {clock(r.waited)}</small>)}
 <button onClick={()=>{setRunning(false);setChecks(runQueueChecks());}}>Run departure queue checks</button>
 {checks&&<div aria-live="polite"><strong>{checks.filter(c=>c.passed).length}/{checks.length} queue scenarios passed</strong>{checks.map(c=><small key={c.count} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.count} aircraft · {c.violations} overlaps · longest planned wait {clock(c.maxWait)}</small>)}</div>}
 </details>;
}
