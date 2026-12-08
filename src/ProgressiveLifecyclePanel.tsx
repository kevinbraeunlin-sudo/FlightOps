import React from "react";
import {progressiveDayReport} from "./progressiveLifecycleLab.js";
import {GROUND_TASKS} from "./groundTiming.js";
const hm=(t:number)=>Number.isFinite(t)?new Date(t).toISOString().slice(11,16)+"Z":"—";
export default function ProgressiveLifecyclePanel({state,scenario,selected,onSelect,error}:{state:any;scenario:any;selected:number|null;onSelect:(id:number)=>void;error?:string}){
 if(error)return <section className="traffic-lab"><h3>POE lifecycle preview</h3><p role="alert">{error}</p></section>;
 if(!state)return null;
 const report=progressiveDayReport(state),t=state.tails.find((a:any)=>a.id===selected),r=t&&state.records[t.flightKey];
 const last=t&&Object.values(state.records).filter((x:any)=>x.aircraftId===t.id&&x.actual.IN!=null).sort((a:any,b:any)=>b.actual.IN-a.actual.IN)[0] as any;
 return <section className="traffic-lab"><h3>POE · Schedule Dispatcher &amp; Ground Handling</h3><small>Independent lifecycle preview · same fictional schedule and checkpoint {hm(state.cursor)}. Scripted movement events, not the aircraft on the map. No actual taxi paths or runway clearance in POE yet.</small>
 <div className="ops-kpis">{[[report.planned,"Planned legs"],[report.unassigned,"Unassigned"],[report.completed,"Completed"],[report.lateOut,"Late OUT"],[report.blocked,"Blocked"]].map(([n,l])=><div key={String(l)}><strong>{n}</strong><small>{l}</small></div>)}</div>
 <small>{Object.entries(report.phases).map(([p,n])=>p+": "+n).join(" · ")}</small>
 <label>POE aircraft<select value={selected??""} onChange={e=>{if(e.target.value)onSelect(Number(e.target.value));}}><option value="">Select aircraft</option>{state.tails.map((a:any)=><option key={a.id} value={a.id}>{scenario.carriers[a.id]} · {scenario.profile.fleet.find((x:any)=>x.id===a.id)?.registration} · {a.phase}</option>)}</select></label>
 {t&&<><strong>{t.phase} · {t.modelId}</strong>{r&&<><small>Flight {scenario.carriers[t.id]}{r.number} · STD {hm(r.scheduled)} · ready {hm(r.readyAt)}</small>
 {t.tasks.map((x:any)=><small key={x.id}>{GROUND_TASKS.find(k=>k.id===x.id)?.label||x.id} · {hm(x.start)}–{hm(x.end)} · {x.status}</small>)}
 <small>OUT {hm(r.actual.OUT)} · OFF {hm(r.actual.OFF)} · ON {hm(r.actual.ON)} · IN {hm(r.actual.IN)}</small></>}
 {last&&<small>Last completed {scenario.carriers[t.id]}{last.number} · OUT {hm(last.actual.OUT)} · OFF {hm(last.actual.OFF)} · ON {hm(last.actual.ON)} · IN {hm(last.actual.IN)}</small>}
 <details><summary>Planned duties · {t.duties.length}</summary>{t.duties.map((x:any)=><small key={x.routeId+":"+x.scheduled}>{scenario.carriers[t.id]}{x.number} · {hm(x.scheduled)} · {state.records[x.routeId+":"+x.scheduled].status}</small>)}</details></>}
 </section>;
}
