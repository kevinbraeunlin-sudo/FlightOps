import React,{useEffect,useMemo,useState,useRef} from "react";
import GroundTrafficLabCanvas from "./GroundTrafficLabCanvas";
import {LAB_SCENARIOS,LAB_DURATION,labScenario,labSnapshot,runLabChecks,supportsFollowingControl,labControlledSnapshot,runFollowingChecks} from "./groundTrafficLab.js";
export default function GroundTrafficLab(){
 const [id,setId]=useState("following"),[seconds,setSeconds]=useState(0),[running,setRunning]=useState(false),[rate,setRate]=useState(5),[checks,setChecks]=useState<ReturnType<typeof runLabChecks>|null>(null),[page,setPage]=useState(0),[details,setDetails]=useState(false),[timing,setTiming]=useState({maxGap:0,late:0,maxDetector:0,samples:0});
 const [control,setControl]=useState(true),[controlChecks,setControlChecks]=useState<ReturnType<typeof runFollowingChecks>|null>(null);
 const controlled=control&&supportsFollowingControl(id);
 const stats=useRef({maxGap:0,late:0,maxDetector:0,samples:0});
 const scene=useMemo(()=>labScenario(id),[id]),measured=useMemo(()=>{const start=performance.now(),snap=controlled?labControlledSnapshot(id,seconds):labSnapshot(id,seconds);return {snap,ms:performance.now()-start};},[id,seconds,controlled]),snap=measured.snap;
 useEffect(()=>{if(!running)return;stats.current.maxDetector=Math.max(stats.current.maxDetector,measured.ms);stats.current.samples++;},[measured,running]);
 useEffect(()=>{if(!running)return;let last=performance.now();const timer=window.setInterval(()=>{const now=performance.now(),gap=now-last,dt=Math.min(.25,gap/1000);last=now;stats.current.maxGap=Math.max(stats.current.maxGap,gap);if(gap>150)stats.current.late++;setSeconds(t=>Math.min(LAB_DURATION,t+dt*rate));},100);return()=>window.clearInterval(timer);},[running,rate,id]);
 useEffect(()=>{if(seconds>=LAB_DURATION)setRunning(false);},[seconds]);
 useEffect(()=>{if(!running)setTiming({...stats.current});},[running]);
 const reset=()=>{setRunning(false);setSeconds(0);stats.current={maxGap:0,late:0,maxDetector:0,samples:0};setTiming({...stats.current});};
 return <section className="traffic-lab"><h3>Ground traffic test lab</h3><small>Isolated fictional test airport. No purchases, schedule changes or save changes. Live airline operations continue independently.</small>
 <label>Scenario<select value={id} onChange={e=>{reset();setPage(0);setId(e.target.value);}}>{LAB_SCENARIOS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
 <small>{scene.description}</small>
 {supportsFollowingControl(id)&&<label><input type="checkbox" checked={control} onChange={e=>{reset();setControl(e.target.checked);}}/> Enable following control</label>}
 <small>{controlled?"Same-direction spacing control · lead aircraft accelerates after 45s. Amber aircraft are speed-regulated.": "Detection only · no automatic separation in this scenario."}</small>
 <div className="traffic-lab-controls"><button onClick={()=>{if(running)setRunning(false);else{if(seconds>=LAB_DURATION){setSeconds(0);stats.current={maxGap:0,late:0,maxDetector:0,samples:0};}setRunning(true);}}}>{running?"Pause":"Play"}</button><button onClick={reset}>Reset</button><button onClick={()=>{setRunning(false);setSeconds(30);}}>Conflict checkpoint</button><select aria-label="Test speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
 <label>Test time · {seconds.toFixed(1)} / {LAB_DURATION}s<input type="range" min="0" max={LAB_DURATION} step=".5" value={seconds} onChange={e=>{setRunning(false);setSeconds(Number(e.target.value));}}/></label>
 {scene.paths.length>2&&<label>Visible taxiways<select value={page} onChange={e=>setPage(Number(e.target.value))}>{Array.from({length:Math.ceil(scene.lines.length/5)},(_,i)=><option key={i} value={i}>{i*5+1}–{Math.min(scene.lines.length,(i+1)*5)} of {scene.lines.length}</option>)}</select></label>}
 <div className="traffic-lab-map"><GroundTrafficLabCanvas scene={scene} snap={snap} page={page}/></div>
 <div className="ops-kpis">{[[snap.aircraft.length,"Moving"],[snap.occupied.length,"Segments"],[snap.conflicts.length,"Potential conflicts"],[snap.unlocated,"Unlocated"]].map(([n,l])=><div key={l}><strong>{n}</strong><small>{l}</small></div>)}</div>
 {snap.control&&<div className="traffic-lab-following"><strong>{snap.control.regulated} speed-regulated · {snap.control.violations} spacing violations</strong><small>Minimum current centre-to-centre gap {snap.control.minGapM.toFixed(1)} m · required {snap.control.requiredGapM.toFixed(1)} m (game calibration)</small><small>Maximum progress loss: {snap.control.maxLossM.toFixed(1)} m versus unrestricted movement</small>{snap.markers.filter(m=>m.leaderId!=null).slice(page*5,page*5+5).map(m=><small key={m.id}>{m.number} · {m.groundSpeedKt.toFixed(1)} kt / free {(m.freeSpeedMps/.514444).toFixed(1)} kt · gap {m.gapM.toFixed(1)} m</small>)}</div>}
 <small>Pair candidates: {snap.candidatePairs} / {snap.totalPairs}</small>
 <details open={details} onToggle={e=>setDetails(e.currentTarget.open)}><summary>Conflict details</summary>{details&&<div className="traffic-lab-conflicts">{snap.conflicts.slice(0,12).map(c=><small className="ops-warn" key={c.aircraftIds.join(":")}>{c.numbers.join(" / ")} · {c.kind} · {c.distanceM} m</small>)}{snap.conflicts.length>12&&<small>+{snap.conflicts.length-12} more pairs</small>}{!snap.conflicts.length&&<small>No current conflicts.</small>}</div>}</details>
 {!running&&timing.samples>0&&<small>Last playback · longest tick {Math.round(timing.maxGap)} ms · ticks over 150 ms: {timing.late} · longest snapshot {timing.maxDetector.toFixed(1)} ms ({timing.samples} samples)</small>}
 <button className="primary" onClick={()=>{setRunning(false);setChecks(runLabChecks());}}>Run all detector checks</button>
 <button onClick={()=>{setRunning(false);setControlChecks(runFollowingChecks());}}>Run following control checks</button>
 {controlChecks&&<div aria-live="polite"><strong>{controlChecks.filter(c=>c.passed).length}/{controlChecks.length} control scenarios passed</strong>{controlChecks.map(c=><small key={c.id} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.label} · min spacing margin {c.minMarginM.toFixed(1)} m · braking / recovery {c.braked&&c.recovered?"OK":"failed"}</small>)}</div>}
 {checks&&<div aria-live="polite"><strong>{checks.filter(c=>c.passed).length}/{checks.length} scenarios passed</strong>{checks.map(c=><small key={c.id} className={c.passed?"ops-ok":"ops-warn"}>{c.passed?"✓":"✗"} {c.label} · {c.detected}/{c.expected} expected pairs</small>)}</div>}</section>;
}
