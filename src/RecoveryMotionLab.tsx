import React,{useEffect,useMemo,useState} from "react";
import GroundTrafficLabCanvas from "./GroundTrafficLabCanvas";
import {RECOVERY_CASES,recoveryScene,recoverySnapshot,runRecoveryMotionChecks} from "./recoveryMotion.js";
export default function RecoveryMotionLab(){
 const [id,setId]=useState("west"),[seconds,setSeconds]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(10),[checks,setChecks]=useState<ReturnType<typeof runRecoveryMotionChecks>|null>(null);
 const scene=useMemo(()=>recoveryScene(id),[id]),snap=useMemo(()=>recoverySnapshot(scene,seconds),[scene,seconds]);
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;setSeconds(t=>Math.min(scene.duration,t+dt*rate));},100);return()=>window.clearInterval(timer);},[running,rate,scene]);
 useEffect(()=>{if(seconds>=scene.duration)setRunning(false);},[seconds,scene]);
 const reset=()=>{setRunning(false);setSeconds(0);};
 return <section className="traffic-lab"><h3>Aircraft recovery motion lab</h3><small>Fictional verified geometry only. Staged tug retreat, opposing aircraft passes, then taxi resumes. No live airline or save changes.</small>
 <label>Recovery scenario<select value={id} onChange={e=>{reset();setId(e.target.value);}}>{RECOVERY_CASES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
 <div className="traffic-lab-controls"><button onClick={()=>{if(running)setRunning(false);else{if(seconds>=scene.duration)setSeconds(0);setRunning(true);}}}>{running?"Pause":"Play"}</button><button onClick={reset}>Reset</button><select aria-label="Recovery test speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10,20].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Recovery time · {seconds.toFixed(1)} / {scene.duration}s<input type="range" min="0" max={scene.duration} step=".5" value={seconds} onChange={e=>{setRunning(false);setSeconds(Number(e.target.value));}}/></label>
 <div className="traffic-lab-map"><GroundTrafficLabCanvas scene={scene} snap={snap} page={0}/></div>
 <strong>{snap.frame.stage}</strong><small>{scene.selection?"T"+String(scene.selection.aircraftId).padStart(3,"0")+" → "+scene.selection.refugeId+" · "+scene.selection.distanceM+" m":"No verified retreat; both remain stopped"}</small>
 <small>Gap {snap.frame.gapM.toFixed(1)} m · required {snap.frame.requiredGapM.toFixed(1)} m · {snap.frame.violations} spacing violations</small>
 {snap.frame.states.map(s=><small key={s.id}>{s.number} · {s.modelId} · {s.status} · {s.groundSpeedKt.toFixed(1)} kt</small>)}
 <button onClick={()=>{setRunning(false);setChecks(runRecoveryMotionChecks());}}>Run all recovery motion checks</button>
 {checks&&<div aria-live="polite"><strong>{checks.filter(c=>c.passed).length}/{checks.length} recovery motion scenarios passed</strong>{checks.map(c=><small key={c.id} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.label} · min gap {c.minGapM.toFixed(1)} m · max tug {c.maxReverseKt.toFixed(1)} kt</small>)}</div>}
 </section>;
}
