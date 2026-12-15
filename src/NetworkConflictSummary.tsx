import React,{useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {shortAirport} from "./routeGroups.js";
import {routeAvailabilitySource} from "./routeAvailability.js";
import {networkConflictReview} from "./networkConflictPlanning.js";
const stamp=(at:number)=>new Date(at).toISOString().slice(0,16).replace("T"," ")+" Z";
const labels:Record<string,string>={aircraft:"Aircraft missing",rotation:"Linked rotation",type:"Aircraft type",ground:"Ground issue",unknown:"Not confirmed",delay:"Expected delay",overlap:"Estimated overlap"};
export default function NetworkConflictSummary({profile,view,now,busy,onEdit}:{profile:Profile;view:any;now:number;busy:boolean;onEdit:(id:number)=>void}){
 const [report,setReport]=useState<any>(null),[error,setError]=useState(""),[limit,setLimit]=useState(12);
 if(!(profile.routes||[]).some(r=>r.enabled))return null;
 function review(){try{const at=Math.ceil(now/60000)*60000,source=routeAvailabilitySource(profile,view,at,{extend:true});setReport(networkConflictReview(profile,source,at));setLimit(12);setError("");}catch(e){setReport(null);setError(String(e));}}
 const currentMissing=view?.active?(view.flights||[]).filter((r:any)=>r.scheduled>=view.at&&r.actual?.IN==null&&r.aircraftId==null).length:null;
 return <div className="homebase-summary"><div className="compact-title"><strong>Weekly network check</strong>{currentMissing!=null&&currentMissing>0?<small className="error">{currentMissing} upcoming legs unassigned</small>:report?<small>{report.issues.length} notices</small>:null}</div><button disabled={busy} onClick={review}>{report?"Refresh network check":"Check next 7 days"}</button>{error&&<p role="alert">{error}</p>}
 {report&&<><small>Snapshot {stamp(report.from)} · {report.requested} scheduled legs · {report.covered} without detected issue</small>{report.projected&&<small>Includes estimated future assignments.</small>}{report.uncertain&&<small>Planning horizon or current state is incomplete. Unknown does not mean aircraft shortage.</small>}{report.issues.length===0?<small>{report.uncertain?"No conflict detected in available data.":"No conflicts detected in this snapshot."}</small>:<details open><summary>{report.issues.length-report.unknown} warnings · {report.unknown} unconfirmed</summary>{report.issues.slice(0,limit).map((x:any)=><div className="homebase-summary" key={x.key+":"+x.kind}><div className="compact-title"><strong>{x.number} · {shortAirport(x.origin)} → {shortAirport(x.destination)}</strong><small>{labels[x.kind]??x.kind}</small></div><small>{stamp(x.scheduled)}{x.projected?" · Forecast":""}</small><small>{x.reason}</small>{x.modelIds?.length>0&&<small>{x.modelIds.map((id:string)=>getAircraft(id)?.name??id).join(" / ")}</small>}<button disabled={busy} onClick={()=>onEdit(x.editRouteId)}>Review flight plan →</button></div>)}{report.issues.length>limit&&<button onClick={()=>setLimit(n=>n+20)}>Show more notices</button>}</details>}<small>Refresh after changing schedules or buying aircraft. This is a forecast, not an operational guarantee.</small></>}
 </div>;
}
