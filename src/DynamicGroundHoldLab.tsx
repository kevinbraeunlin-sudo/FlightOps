import React,{useEffect,useMemo,useState} from "react";
import {continueDeparture,dynamicDeparturePosition,dynamicHoldFixture} from "./dynamicGroundHold.js";
import {distance} from "./runwayPlanning.js";
export default function DynamicGroundHoldLab(){
 const [model,setModel]=useState("a320neo"),[ms,setMs]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(5),[wait,setWait]=useState(30);
 const [result,setResult]=useState<ReturnType<typeof continueDeparture>|null>(null),[error,setError]=useState("");
 const fixture=useMemo(()=>dynamicHoldFixture(model),[model]),base=fixture.base,duration=result?.plan.durationMs??base.durationMs;
 const p=dynamicDeparturePosition(base,result,ms),original=dynamicDeparturePosition(base,null,ms);
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),dt=Math.min(250,now-last);last=now;setMs(t=>Math.min(duration,t+dt*rate));},80);return()=>window.clearInterval(timer);},[running,rate,duration]);
 useEffect(()=>{if(ms>=duration)setRunning(false);},[ms,duration]);
 function reset(){setRunning(false);setMs(0);setResult(null);setError("");}
 function hold(){try{setResult(continueDeparture(base,{version:1,atMs:Math.round(ms),waitMs:wait*1000},model,1));setError("");}catch(e){setError(e instanceof Error?e.message:String(e));}}
 const [a,b,c]=fixture.points,xy=(q:{lat:number,lng:number})=>({x:20+240*(q.lng-a.lng)/(b.lng-a.lng),y:24+80*(q.lat-a.lat)/(c.lat-a.lat)}),dot=xy(p),ghost=xy(original);
 return <section className="traffic-lab"><h3>Dynamic in-motion hold lab</h3><small>Fictional connected route, production taxi kinetics. One command while rolling; no airline save or live traffic changes.</small>
 <label>Aircraft<select value={model} onChange={e=>{reset();setModel(e.target.value);}}>{["a320neo","a350-900","a380-800"].map(m=><option key={m}>{m}</option>)}</select></label>
 <div className="traffic-lab-controls"><button onClick={()=>{if(ms>=duration){reset();setRunning(true);}else setRunning(!running);}}>{running?"Pause":"Play"}</button><button onClick={reset}>Reset</button><select aria-label="Dynamic hold playback speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Simulation time · {(ms/1000).toFixed(1)} / {(duration/1000).toFixed(1)}s<input type="range" min="0" max={duration} step="1" value={Math.round(ms)} onChange={e=>{setRunning(false);setMs(Number(e.target.value));}}/></label>
 <svg viewBox="0 0 280 128" width="100%" role="img" aria-label="Taxi path, aircraft and unrestricted comparison"><path d="M20 24 H260 V104" fill="none" stroke="#8b96a3" strokeWidth="2"/><circle cx={ghost.x} cy={ghost.y} r="5" fill="none" stroke="#999" strokeWidth="1.5"/><g transform={`translate(${dot.x} ${dot.y}) rotate(${p.heading})`}><path d="M0 -9 L3 -1 L8 3 L8 5 L2 3 L2 8 L-2 8 L-2 3 L-8 5 L-8 3 L-3 -1 Z" fill="#ffc845"/></g></svg>
 <strong>{p.phase} · {p.groundSpeedKt.toFixed(1)} kt</strong><small>Grey ring: unrestricted baseline · distance apart {(distance(p,original)*1852).toFixed(0)} m</small>
 <label>Stationary wait<select value={wait} disabled={!!result} onChange={e=>setWait(Number(e.target.value))}>{[15,30,60,120].map(n=><option key={n} value={n}>{n}s</option>)}</select></label>
 <button className="primary" disabled={!!result||p.phase!=="Taxi-out"||p.groundSpeedKt<=0} onClick={hold}>Issue hold now</button>
 {error&&<p role="alert">{error}</p>}
 {result&&<div aria-live="polite"><small>Command {(result.command.atMs/1000).toFixed(1)}s · stop {(result.stoppedAtMs/1000).toFixed(1)}s · resume {(result.resumeAtMs/1000).toFixed(1)}s</small><small>Braking distance {result.brakeM.toFixed(1)} m · revised departure delay +{(result.delayMs/1000).toFixed(1)}s</small><small>Original route retained. Reset to issue another command.</small></div>}
 </section>;
}
