import React from "react";
import {getAircraft} from "./aircraft.js";
import type {Profile} from "./AirlineSetup";
const stamp=(n:number)=>Number.isFinite(n)?new Date(n).toISOString().slice(0,16).replace("T"," ")+" UTC":"—";
export default function TypeWeekSummary({profile,plan}:{profile:Profile;plan:any}){
 const fleet=new Map((profile.fleet||[]).map(a=>[a.id,a]));
 return <div className="homebase-summary"><div className="compact-title"><strong>Weekly type availability</strong><strong>{plan.covered}/{plan.requested} rotations</strong></div>
 <small>{plan.unknown?plan.unknown+" not confirmed · ":""}{plan.requested-plan.covered-plan.unknown} without a known feasible aircraft</small>
 {Object.entries(plan.counts).map(([id,count])=><div key={id} className="compact-title"><span>{getAircraft(id)?.model??id}</span><small>{String(count)} estimated rotations</small></div>)}
 <details><summary>Departure availability by day</summary>{plan.rows.map((r:any)=><div key={r.departure} className="homebase-summary"><div className="compact-title"><strong>{stamp(r.departure)}</strong><small>{r.status==="covered"?"Covered":r.status==="unknown"?"Unknown":"No known slot"}</small></div><small>Return {stamp(r.returnDeparture)} · hub ready {stamp(r.ready)}</small>{r.modelId&&<small>Example allocation: {getAircraft(r.modelId)?.model??r.modelId}</small>}{[...new Set<string>(r.available.map((a:any)=>a.modelId))].map(id=><small key={id}>{getAircraft(id)?.model??id}: {r.available.filter((a:any)=>a.modelId===id).length} available after earlier proposed rotations · {r.available.filter((a:any)=>a.modelId===id).map((a:any)=>fleet.get(a.id)?.registration??a.id).join(", ")}</small>)}</div>)}</details>
 {plan.projected&&<small>Includes read-only weekly projections beyond currently committed POE duties.</small>}<small>All registrations of the allowed types are checked together. Example allocations are not fixed assignments; the dispatcher selects the actual tail. Known gaps include the return and turnaround. Unknown dates are not proven unavailable.</small></div>;
}
