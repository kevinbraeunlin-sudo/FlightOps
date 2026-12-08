import React from "react";
import {progressiveDayReport} from "./progressiveLifecycleLab.js";
import {groundPreviewPose} from "./progressiveGround.js";
import {GROUND_TASKS} from "./groundTiming.js";
const hm=(t:number)=>Number.isFinite(t)?new Date(t).toISOString().slice(11,16)+"Z":"—";
export default function ProgressiveLifecyclePanel({state,scenario,selected,onSelect,error}:{state:any;scenario:any;selected:number|null;onSelect:(id:number)=>void;error?:string}){
 if(error)return <section className="traffic-lab"><h3>POE lifecycle preview</h3><p role="alert">{error}</p></section>;
 if(!state)return null;
 const report=progressiveDayReport(state),t=state.tails.find((a:any)=>a.id===selected),r=t&&state.records[t.flightKey],g=r?.groundPreview,pose=groundPreviewPose(g,state.cursor),mapped=state.groundMode==="mapped-outbound-preview"||state.groundMode==="live-outbound",live=state.groundMode==="live-outbound",previews=Object.values(state.records).map((x:any)=>x.groundPreview).filter(Boolean);
 const last=t&&Object.values(state.records).filter((x:any)=>x.aircraftId===t.id&&x.actual.IN!=null).sort((a:any,b:any)=>b.actual.IN-a.actual.IN)[0] as any;
 return <section className="traffic-lab"><h3>POE · Schedule Dispatcher &amp; Ground Handling</h3><small>Independent lifecycle preview · checkpoint {hm(state.cursor)}. {live?"Live AFC pushback and taxi-out from initial mapped stands. Actual poses in POE map mode. Stops at runway protection until Tower exists; no arrivals.":mapped?"Mapped pushback preview.":"Scripted movement events, not aircraft on the map."}</small>
 <div className="ops-kpis">{[[report.planned,"Planned legs"],[report.unassigned,"Unassigned"],[report.completed,"Completed"],[report.lateOut,"Late OUT"],[report.blocked,"Blocked"]].map(([n,l])=><div key={String(l)}><strong>{n}</strong><small>{l}</small></div>)}</div>
 {mapped&&<div className="ops-kpis">{[[previews.filter((x:any)=>x.stage==="Pushback").length,"Mapped pushback"],[previews.filter((x:any)=>x.stage==="Taxi route ready").length,"Route ready"],[previews.filter((x:any)=>x.stage==="Blocked").length,"Geometry blocked"]].map(([n,l])=><div key={String(l)}><strong>{n}</strong><small>{l}</small></div>)}</div>}
 <small>{Object.entries(report.phases).map(([p,n])=>p+": "+n).join(" · ")}</small>
 <label>POE aircraft<select value={selected??""} onChange={e=>{if(e.target.value)onSelect(Number(e.target.value));}}><option value="">Select aircraft</option>{state.tails.map((a:any)=><option key={a.id} value={a.id}>{scenario.carriers[a.id]} · {scenario.profile.fleet.find((x:any)=>x.id===a.id)?.registration} · {a.phase}</option>)}</select></label>
 {t&&<><strong>{t.phase} · {t.modelId}</strong>{r&&<><small>Flight {scenario.carriers[t.id]}{r.number} · STD {hm(r.scheduled)} · ready {hm(r.readyAt)}</small>
 {t.tasks.map((x:any)=><small key={x.id}>{GROUND_TASKS.find(k=>k.id===x.id)?.label||x.id} · {hm(x.start)}–{hm(x.end)} · {x.status}</small>)}
 {g&&<><strong>Ground · {g.stage}</strong><small>Stand {g.stand?.label??"Unavailable"} · {g.mode??"—"}{g.reason?" · "+g.reason:""}</small>{pose&&<small>Position {pose.lat.toFixed(6)}, {pose.lng.toFixed(6)} · heading {Math.round(pose.heading)}° · {pose.groundSpeedKt.toFixed(1)} kt</small>}{g.lastStepAt!=null&&<small>Last second: {(g.lastStepM??0).toFixed(2)} m · {new Date(g.lastStepAt).toISOString().slice(11,19)}Z</small>}{g.motion&&<small>Path progress {g.motion.s.toFixed(1)} / {g.motion.end.toFixed(1)} m · {g.blocker!=null?"Limited by "+(scenario.carriers[g.blocker]||"aircraft")+" "+g.blocker:g.reason||g.motion.kind}</small>}{g.startedAt!=null&&<small>Pushback {hm(live?g.actualStartedAt:g.startedAt)}–{hm(live&&g.stage==="Pushback"?null:g.endsAt)} · initial runway hint {g.runwayEnd}</small>}{g.taxi&&<small>Route assigned {hm(g.routeComputedAt)} · runway {g.taxi.runwayEnd} · {g.taxi.points.length} points</small>}</>}
 <small>OUT {hm(r.actual.OUT)} · OFF {hm(r.actual.OFF)} · ON {hm(r.actual.ON)} · IN {hm(r.actual.IN)}</small></>}
 {last&&<small>Last completed {scenario.carriers[t.id]}{last.number} · OUT {hm(last.actual.OUT)} · OFF {hm(last.actual.OFF)} · ON {hm(last.actual.ON)} · IN {hm(last.actual.IN)}</small>}
 <details><summary>Planned duties · {t.duties.length}</summary>{t.duties.map((x:any)=><small key={x.routeId+":"+x.scheduled}>{scenario.carriers[t.id]}{x.number} · {hm(x.scheduled)} · {state.records[x.routeId+":"+x.scheduled].status}</small>)}</details></>}
 </section>;
}
