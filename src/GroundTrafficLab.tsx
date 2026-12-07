import React,{useEffect,useMemo,useState} from "react";
import {LAB_SCENARIOS,LAB_DURATION,labScenario,labSnapshot,runLabChecks} from "./groundTrafficLab.js";
export default function GroundTrafficLab(){
 const [id,setId]=useState("following"),[seconds,setSeconds]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(5),[checks,setChecks]=useState<ReturnType<typeof runLabChecks>|null>(null);
 const scene=useMemo(()=>labScenario(id),[id]),snap=useMemo(()=>labSnapshot(id,seconds),[id,seconds]);
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;setSeconds(t=>Math.min(LAB_DURATION,t+dt*rate));},100);return()=>window.clearInterval(timer);},[running,rate,id]);
 useEffect(()=>{if(seconds>=LAB_DURATION)setRunning(false);},[seconds]);
 const affected=new Set(snap.conflicts.flatMap(c=>c.aircraftIds)),b=scene.bounds;
 const reset=()=>{setRunning(false);setSeconds(0);};
 return <section className="traffic-lab"><h3>Ground traffic test lab</h3><small>Isolated fictional test airport. No purchases, schedule changes or save changes. Live airline operations continue independently.</small>
 <label>Scenario<select value={id} onChange={e=>{reset();setId(e.target.value);}}>{LAB_SCENARIOS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
 <small>{scene.description} Detection only: test aircraft do not stop yet.</small>
 <div className="traffic-lab-controls"><button onClick={()=>{if(running)setRunning(false);else{if(seconds>=LAB_DURATION)setSeconds(0);setRunning(true);}}}>{running?"Pause":"Play"}</button><button onClick={reset}>Reset</button><button onClick={()=>{setRunning(false);setSeconds(30);}}>Conflict checkpoint</button><select aria-label="Test speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Test time · {seconds.toFixed(1)} / {LAB_DURATION}s<input type="range" min="0" max={LAB_DURATION} step=".5" value={seconds} onChange={e=>{setRunning(false);setSeconds(Number(e.target.value));}}/></label>
 <div className="traffic-lab-map"><svg aria-label="Fictional taxiway conflict test" viewBox={`${b.x} ${-b.y-b.height} ${b.width} ${b.height}`} style={{width:"100%",height:"auto",display:"block"}}>
 {scene.lines.map(l=><line key={l.id} x1={l.x1} y1={-l.y1} x2={l.x2} y2={-l.y2} stroke={snap.occupied.some(o=>o.edge===l.id)?"#e9b957":"#63748b"} strokeWidth="3"/>)}
 {snap.markers.map(m=><g key={m.id} transform={`translate(${m.x},${-m.y})`}><g transform={`rotate(${m.heading})`}><path d="M0 -16 L4 -3 L15 5 L15 9 L4 5 L3 13 L8 17 L-8 17 L-3 13 L-4 5 L-15 9 L-15 5 L-4 -3 Z" fill={affected.has(m.id)?"#f07f79":"#f3bf4d"}/></g><text y="-23" textAnchor="middle" fill="#e1e8ef" fontSize="18">{m.number}</text></g>)}
 </svg></div>
 <div className="ops-kpis">{[[snap.aircraft.length,"Moving"],[snap.occupied.length,"Segments"],[snap.conflicts.length,"Potential conflicts"],[snap.unlocated,"Unlocated"]].map(([n,l])=><div key={l}><strong>{n}</strong><small>{l}</small></div>)}</div>
 {snap.conflicts.slice(0,12).map(c=><small className="ops-warn" key={c.aircraftIds.join(":")}>{c.numbers.join(" / ")} · {c.kind} · {c.distanceM} m</small>)}{snap.conflicts.length>12&&<small>+{snap.conflicts.length-12} more pairs</small>}
 <button className="primary" onClick={()=>{setRunning(false);setChecks(runLabChecks());}}>Run all detector checks</button>
 {checks&&<div aria-live="polite"><strong>{checks.filter(c=>c.passed).length}/{checks.length} scenarios passed</strong>{checks.map(c=><small key={c.id} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.label} · {c.detected}/{c.expected} expected pairs</small>)}</div>}</section>;
}
