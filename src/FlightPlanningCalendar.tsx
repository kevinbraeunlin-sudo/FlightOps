import React,{useMemo,useState,useRef,useEffect} from "react";
import type {Profile} from "./AirlineSetup";
import {planningWeek,proposedDuties,knownDuties,planningConflicts} from "./flightPlanningCalendar.js";
import {requestSimulation} from "./simulationClient.js";
const DAY=86400000,hm=(n:number)=>new Date(n).toISOString().slice(11,16);
export default function FlightPlanningCalendar({profile,view,forecast,now,legs,modelIds,excludeIds=[]}:{profile:Profile;view:any;forecast:any[];now:number;legs:any[];modelIds:string[];excludeIds?:number[]}){
 const tails=(profile.fleet||[]).filter(a=>modelIds.includes(a.modelId)),[selected,setSelected]=useState<number|null>(null),[projected,setProjected]=useState<any>(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),token=useRef(0);
 const aircraft=tails.find(a=>a.id===selected)??tails[0],range=planningWeek(now);
 useEffect(()=>()=>{token.current++;},[]);
 const change=(id:number)=>{token.current++;setSelected(id);setProjected(null);setLoading(false);setError("");};
 const refresh=async()=>{if(!aircraft)return;const t=++token.current;setLoading(true);setError("");try{const result=await requestSimulation({type:"week",profile,aircraftId:aircraft.id,now},null,{key:"planning-week",priority:5});if(t===token.current)setProjected({...result,aircraftId:aircraft.id});}catch(e){if(t===token.current)setError(String(e));}finally{if(t===token.current)setLoading(false);}};
 const extra=projected?.aircraftId===aircraft?.id&&projected?.available?projected.rows:[];
 const known=useMemo(()=>aircraft?knownDuties(profile,aircraft,view?.flights||[],[...forecast,...extra],range,excludeIds):[],[profile,aircraft,view,forecast,extra,range.start,Math.floor(now/60000),excludeIds]);
 const proposed=aircraft?planningConflicts(proposedDuties(profile,legs,aircraft.modelId,range,now),known):[];
 const count=proposed.filter(r=>r.conflicts.length).length;
 const days=Array.from({length:7},(_,i)=>range.start+i*DAY),hours=[0,4,8,12,16,20,24];
 if(!aircraft)return <small>Choose an owned aircraft type to preview flight times.</small>;
 return <div className="planning-calendar homebase-summary"><div className="compact-title"><strong>Weekly schedule preview</strong><small>UTC · next 7 days</small></div>
 <label>Inspect aircraft<select aria-label="Inspect aircraft calendar" value={aircraft.id} onChange={e=>change(Number(e.target.value))}>{tails.map(a=><option key={a.id} value={a.id}>{a.registration}</option>)}</select></label>
 {!view?.poe&&view?.active&&<button disabled={loading} onClick={refresh}>{loading?"Calculating forecast…":"Refresh existing duty forecast"}</button>}
 {error&&<small role="alert">{error}</small>}
 <strong role="status" className={count?"ops-warn":""}>{!proposed.length?"No proposed departures in this window":count?count+" proposed departures with a known overlap":"No known time overlaps"}</strong>
 <small>Preview only · includes estimated turnaround after each flight. Existing assignments may be incomplete, especially beyond the current forecast. No overlap does not guarantee availability, airport continuity or a gate.</small>
 <div className="weekly-board planning-week"><div className="weekly-clock"><div className="weekly-head">UTC</div><div className="weekly-track">{hours.map(h=><small key={h} style={{top:h/24*100+"%"}}>{String(h).padStart(2,"0")}:00</small>)}</div></div>{days.map(day=><div key={day} className="weekly-day"><div className="weekly-head">{new Date(day).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",timeZone:"UTC"})}</div><div className="weekly-track">{hours.map(h=><i key={h} style={{top:h/24*100+"%"}}/>)}{[...known,...proposed].filter(r=>r.start<day+DAY&&r.end>day).map(r=>{const start=Math.max(day,r.start),end=Math.min(day+DAY,r.end),conflict=r.kind==="proposed"&&r.conflicts?.length;return <div key={r.id} className={"planning-block "+r.kind+(conflict?" conflict":"")} style={{top:(start-day)/DAY*100+"%",height:(end-start)/DAY*100+"%"}} title={r.label+" · "+hm(r.start)+"–"+hm(r.end)+" UTC"}><span>{r.label}</span></div>;})}</div></div>)}</div>
 <div className="planning-legend"><span>Existing / forecast</span><span>Proposed duty</span><span>Known overlap</span></div>
 {proposed.filter(r=>r.conflicts.length).map(r=><small key={r.id} className="ops-warn">{new Date(r.start).toISOString().slice(0,10)} · {hm(r.start)} · {r.label} overlaps {r.conflicts.length} duty interval(s).</small>)}
 <small>Changing the departure time or weekdays updates this preview immediately. Dynamic dispatcher remains responsible for allocation.</small></div>;
}
