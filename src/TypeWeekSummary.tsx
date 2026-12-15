import React from "react";
import {getAircraft} from "./aircraft.js";
import type {Profile} from "./AirlineSetup";
const stamp=(n:number)=>Number.isFinite(n)?new Date(n).toISOString().slice(0,16).replace("T"," ")+" UTC":"—";
export default function TypeWeekSummary({profile,plan}:{profile:Profile;plan:any}){
 const fleet=new Map((profile.fleet||[]).map(a=>[a.id,a]));
 return <div className="homebase-summary"><div className="compact-title"><strong>Weekly type availability</strong><strong>{plan.covered}/{plan.requested} rotations</strong></div>
 <small>{plan.unknown?plan.unknown+" not confirmed · ":""}{plan.requested-plan.covered-plan.unknown} without a known feasible aircraft</small>
 {Object.entries(plan.counts).map(([id,count])=><div key={id} className="compact-title"><span>{getAircraft(id)?.model??id}</span><small>{String(count)} rotations · {plan.ownedByType?.[id]??"—"} owned</small></div>)}
 <details><summary>Departure availability by day</summary>{plan.rows.map((r:any)=>{const demand=plan.economy?.byDeparture?.[r.departure];return <div key={r.departure} className="homebase-summary"><div className="compact-title"><strong>{stamp(r.departure)}</strong><small>{r.status==="covered"?"Covered":r.status==="unknown"?"Unknown":"No known slot"}</small></div>{r.modelId&&<small>Suggested type: {getAircraft(r.modelId)?.model??r.modelId}</small>}{demand?.out&&<small>Outbound demand {demand.out.marketShare} · {demand.out.booked}/{demand.out.seats} booked forecast</small>}{demand?.back&&<small>Return demand {demand.back.marketShare} · {demand.back.booked}/{demand.back.seats} booked forecast</small>}<small>Return {stamp(r.returnDeparture)} · hub ready {stamp(r.ready)}</small>
 {Object.keys(plan.counts).map(id=>{const candidates=r.available.filter((a:any)=>a.modelId===id);return <div key={id} className="compact-title"><span>{getAircraft(id)?.model??id}</span><small>{candidates.length}/{plan.ownedByType?.[id]??"—"} known available</small></div>})}
 {!!r.available.length&&<details><summary>Available registrations</summary>{r.available.map((a:any)=><small key={a.id}>{fleet.get(a.id)?.registration??a.id} · {getAircraft(a.modelId)?.model??a.modelId}</small>)}</details>}</div>})}</details>
 {plan.projected&&<small>Includes read-only weekly projections beyond currently committed POE duties.</small>}<small>All allowed types checked together, after earlier proposed rotations. Suggestions are not assignments. Unknown dates are not proven unavailable.</small></div>;
}
