import React,{useEffect,useMemo,useState} from "react";
import {getAircraft} from "./aircraft.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {aircraftFootprint,footprintCorners,buildFootprintDemo,FOOTPRINT_DT,FOOTPRINT_DURATION} from "./aircraftFootprints.js";
export default function AircraftFootprintLab(){
 const [model,setModel]=useState("a350-900"),[time,setTime]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(5);
 const follower=getAircraft("a320neo"),leader=getAircraft(model);
 const rows=useMemo(()=>buildFootprintDemo(follower,leader,taxiDynamics("a320neo",1)),[model]);
 const frame=rows[Math.min(rows.length-1,Math.floor(time/FOOTPRINT_DT+1e-7))];
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;setTime(t=>Math.min(FOOTPRINT_DURATION,t+dt*rate));},80);return()=>window.clearInterval(timer);},[running,rate]);
 useEffect(()=>{if(time>=FOOTPRINT_DURATION)setRunning(false);},[time]);
 const shape=(m:any,x:number)=>footprintCorners(aircraftFootprint({...m,x,y:0,heading:90})).map(p=>p.x+","+(-p.y)).join(" ");
 const stop=rows.find(r=>r.t<45&&r.v<.01);
 return <section className="traffic-lab"><h3>Aircraft footprint control lab</h3><small>Fictional straight path, parked leader beyond the crossing, moves after 45s. No junction lock; physical rectangle + 5m per side (game calibration). Not connected to live dispatch.</small>
 <label>Lead aircraft<select value={model} onChange={e=>{setRunning(false);setTime(0);setModel(e.target.value);}}>{["a320neo","a350-900","a380-800"].map(m=><option key={m}>{m}</option>)}</select></label>
 <div className="traffic-lab-controls"><button onClick={()=>{if(time>=FOOTPRINT_DURATION)setTime(0);setRunning(!running);}}>{running?"Pause":"Play"}</button><button onClick={()=>{setRunning(false);setTime(0);}}>Reset</button><select aria-label="Footprint test speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Time {time.toFixed(1)}s<input type="range" min="0" max={FOOTPRINT_DURATION} step=".2" value={time} onChange={e=>{setRunning(false);setTime(Number(e.target.value));}}/></label>
 <svg viewBox="-160 -85 620 170" width="100%" role="img" aria-label="Moving aircraft protection rectangles at taxiway crossing">
 <path d="M-155 0 H455 M0 -80 V80" stroke="#64748b" strokeWidth="32" fill="none"/><path d="M-155 0 H455 M0 -80 V80" stroke="#dbb65a" strokeWidth="1.5" fill="none"/>
 <polygon points={shape(follower,frame.x)} fill="#f3bf4d" fillOpacity=".15" stroke="#f3bf4d" strokeWidth="1.5"/><polygon points={shape(leader,frame.leadX)} fill="#d48ae4" fillOpacity=".15" stroke="#d48ae4" strokeWidth="1.5"/>
 {[{x:frame.x,m:follower,color:"#f3bf4d"},{x:frame.leadX,m:leader,color:"#d48ae4"}].map((p,i)=><g key={i} transform={`translate(${p.x} 0) rotate(90)`} fill={p.color}><path d="M0 -1 L.08 -.8 L.09 -.25 L.9 .1 L1 .28 L.1 .1 L.08 .72 L.36 .9 L.36 1 L0 .88 L-.36 1 L-.36 .9 L-.08 .72 L-.1 .1 L-1 .28 L-.9 .1 L-.09 -.25 L-.08 -.8 Z" transform={`scale(${p.m.wingspanM/2} ${p.m.lengthM/2})`}/></g>)}
 </svg><strong>A320neo · {(frame.v/.514444).toFixed(1)} kt · {frame.v<.01?"Holding for aircraft":frame.clear<30?"Regulated":"Taxi"}</strong><small>Clear forward distance {frame.clear.toFixed(1)} m · protected-area overlap {frame.overlap?"YES":"No"}</small><small>{stop?"Stop inside junction at x = "+stop.x.toFixed(1)+" m beyond centre":"No stationary phase detected"} · no fixed release timer</small>
 </section>;
}
