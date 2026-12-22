// Geometry-only preflight of the entire native outbound taxi path.
// No Tower permission is issued here. The live controller must grant each
// crossing separately and may stop for actual traffic at every hold.
import {liveRunwayLimit} from './liveAircraftGround.js';
import {crossingPlan} from './progressiveRunwayCrossing.js';
export function verifyXpDepartureCrossings(path,barriers,origin,runwayEnd){
 const first=liveRunwayLimit(path,barriers,origin,runwayEnd),crossings=[];
 let limit=first;
 for(let i=0;i<16;i++){
  if(limit.kind==='holding point'&&limit.distance>.1)return {status:'verified',first,hold:limit,crossings};
  if(limit.kind!=='runway crossing required')return {status:'blocked',reason:limit.kind,first,crossings};
  const plan=crossingPlan(path,{s:limit.distance,end:limit.distance,kind:limit.kind,v:0,complete:true},barriers,origin,runwayEnd);
  if(!plan||plan.end<=limit.distance||plan.next.distance<plan.end)return {status:'blocked',reason:'Unverified transverse runway crossing',first,crossings};
  crossings.push({key:plan.key,holdM:plan.from,clearM:plan.end});
  limit=plan.next;
 }
 return {status:'blocked',reason:'Runway crossing preflight limit',first,crossings};
}
// The graph solver traverses taxiway/taxilane edges only. Permit intermediate
// foreign runway connection nodes ONLY in the explicit second-pass search;
// final selected runway nodes remain blocked except the requested entry.
// Every candidate still requires native physical crossing preflight.
export function xpDepartureBlockedRunwayNodes(pack,runway,entry,allowCrossings=false){
 return [...new Set((allowCrossings?[runway]:pack.features.filter(f=>f.id.startsWith('xp-runway/'))).flatMap(f=>f.nodeIds))].filter(n=>n!==entry);
}
