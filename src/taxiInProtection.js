// Shared actual and preflight taxi-in physical protection. No grant here.
import {liveRunwayLimit} from "./liveAircraftGround.js";
import {crossingPlan} from "./progressiveRunwayCrossing.js";
export function taxiInLimit(path,barriers,origin,from=0){
 const l=liveRunwayLimit(path,barriers,origin,null,from);
 return l.kind==="runway entry not verified"&&Math.abs(l.distance-path.length)<1e-6?{distance:path.length,kind:"on-block"}:l;
}
// A reachable graph path is not necessarily a fully admissible physical taxi
// path. Reuse Tower's exact geometric crossing rules before accepting the
// stand. This is a geometry probe only: live owners, traffic and clearance
// are still checked when the aircraft actually reaches each holding point.
export function verifiedTaxiInLimit(path,barriers,origin,from=0){
 const initial=taxiInLimit(path,barriers,origin,from);
 let limit=initial;
 for(let crossings=0;limit.kind==="runway crossing required";crossings++){
  if(crossings>=12)return null;
  const grant=crossingPlan(path,{s:limit.distance,v:0,kind:limit.kind,complete:true},barriers,origin,null);
  if(!grant||grant.end<=limit.distance)return null;
  limit=taxiInLimit(path,barriers,origin,grant.end);
 }
 return limit.kind==="on-block"?initial:null;
}
