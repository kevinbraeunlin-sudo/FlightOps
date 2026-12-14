// Shared, read-only aircraft assignment policy. Forecasts and physical
// dispatch use the same type/range rules and deterministic preference logic.
// Callers still own readiness, actual location, clearance and commitments.
export function aircraftFitsRoute(route,modelId,model,distance){
 return !!model&&route.modelIds.includes(modelId)&&(!Number.isFinite(model.rangeNm)||distance<=model.rangeNm);
}
export function linkedPredecessor(route){return route.predecessorId??route.returnOfId??null;}

// Preserve each existing readiness policy: physical dispatch puts earliest
// feasible departure first; a scheduled projection already filters readiness
// and favors coverage, continuity, then earlier readiness. Stand preferences
// are physical-dispatch-only. No reservation or state mutation occurs here.
export function assignmentComparator({id,ready,coverage,preferredId,linkedRoute,previousRoute,preferredStand=()=>false,flowStand=()=>false,readyFirst=false}){
 return (a,b)=>{
  const readiness=()=>ready(a)-ready(b);
  return (readyFirst?readiness():0)||
   (coverage.get(id(b))??0)-(coverage.get(id(a))??0)||
   Number(id(b)===preferredId)-Number(id(a)===preferredId)||
   Number(preferredStand(b))-Number(preferredStand(a))||
   Number(flowStand(b))-Number(flowStand(a))||
   Number(linkedRoute!=null&&previousRoute(b)===linkedRoute)-Number(linkedRoute!=null&&previousRoute(a)===linkedRoute)||
   (readyFirst?0:readiness())||id(a)-id(b);
 };
}
