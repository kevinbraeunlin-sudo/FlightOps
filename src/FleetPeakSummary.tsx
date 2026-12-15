import React,{useState} from "react";
import type {Profile} from "./AirlineSetup";
import {getAircraft} from "./aircraft.js";
import {routeAvailabilitySource} from "./routeAvailability.js";
import {fleetPeakReview} from "./fleetPeakPlanning.js";
const stamp=(at:number)=>new Date(at).toISOString().slice(0,16).replace("T"," ")+" Z";
function snapshot(profile:Profile,view:any,now:number){try{const at=Math.ceil(now/60000)*60000;return {report:fleetPeakReview(profile,routeAvailabilitySource(profile,view,at,{extend:true}),at),error:""};}catch(e){return {report:null,error:String(e)};}}
export default function FleetPeakSummary({profile,view,now,busy,go}:{profile:Profile;view:any;now:number;busy:boolean;go:(id:string)=>void}){
 const [{report,error},setSnapshot]=useState(()=>snapshot(profile,view,now));
 if(!report?.types.length&&!error&&!report?.unlinked&&!report?.flexible)return null;
 return <div className="homebase-summary"><div className="compact-title"><strong>Weekly fleet requirement</strong><small>7 days</small></div>
 {error&&<small role="alert">{error}</small>}
 {report&&<><table className="poe-cabin-table"><thead><tr><th>Type</th><th>Owned</th><th>Peak</th><th>Reserve</th></tr></thead><tbody>{report.types.map(t=><tr key={t.modelId}><th scope="row">{getAircraft(t.modelId)?.model??t.modelId}</th><td>{t.owned}</td><td>{t.peak}{!t.complete?"*":""}</td><td className={t.reserve<0?"error":""}>{t.reserve<0?Math.abs(t.reserve)+" short":t.reserve===0?"Full":t.reserve+" spare"+(!t.complete?"*":"")}</td></tr>)}</tbody></table>
 <small>Snapshot {stamp(report.from)} · full round trips with turnaround. Reserve is planned capacity, not guaranteed availability.</small>{report.types.some(t=>t.missing>0)&&<small className="error">{report.types.reduce((n,t)=>n+t.missing,0)} rotations without matching assigned aircraft. Check individual flight plans even if peak capacity fits.</small>}
 {(report.flexible>0||report.unlinked>0||report.unconfirmed>0||report.uncertain)&&<small>* Incomplete forecast: {report.flexible} flexible / unresolved rotations · {report.unlinked} unlinked legs · {report.unconfirmed} unconfirmed rotations.</small>}
 <details><summary>Peak times &amp; availability</summary>{report.types.map(t=><div key={t.modelId} className="homebase-summary"><strong>{getAircraft(t.modelId)?.name??t.modelId}</strong><small>{t.peak?stamp(t.at):"No known scheduled demand"} · {t.knownHubFree??"—"} known free at hub at peak</small>{t.missing>0&&<small className="error">{t.missing} rotations without matching assigned aircraft</small>}{t.unknown>0&&<small>{t.unknown} rotations not confirmed</small>}</div>)}<small>Unknown data can increase actual requirements. No registration is reserved by this check.</small></details>
 {report.types.some(t=>t.reserve<0||t.missing>0)||report.flexible>0||report.unlinked>0?<button onClick={()=>go("Schedule")}>Review flight plans →</button>:null}</>}
 <button disabled={busy} onClick={()=>setSnapshot(snapshot(profile,view,now))}>Refresh weekly overview</button></div>;
}
