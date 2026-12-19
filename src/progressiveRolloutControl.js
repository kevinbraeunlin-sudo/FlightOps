// POE-06 Tower Landing III: traffic-aware choice among verified exits.
// Illustrative game policy, not operational ATC or certified landing performance.
import {arrivalWindow} from "./progressiveArrivalWindow.js";
import {physicalRunway} from "./runwayIdentity.js";
import {liveShapesConflict} from "./liveAircraftGround.js";
export const ROLLOUT_PRESSURE_MS=90000,ROLLOUT_LONG_EXTRA_MS=60000,ROLLOUT_GATE_GAIN_M=150;
export function rolloutTraffic(state,airport,plan,id,at,barriers){
 const window=arrivalWindow(state,airport,plan,id,at,at,barriers,"rollout");
 const waiting=state.tails.filter(t=>{
  if(t.id===id||t.airportId!==airport.id||!["Holding point","Line-up"].includes(t.phase))return false;
  const g=state.records[t.flightKey]?.groundPreview,key=g?.tower?.plan?.key??physicalRunway(g?.taxi?.runwayEnd);
  if(!key||key===plan.key)return true;
  const other=barriers.filter(b=>b.key===key).map(b=>b.shape);
  return !other.length||!plan.shapes?.length||liveShapesConflict(plan.shapes,other);
 }).map(t=>t.id).sort((a,b)=>a-b);
 return {nextArrivalAt:window.earliest,nextArrivalId:window.otherId,waitingDepartures:waiting};
}
export function rolloutUrgent(traffic,at,clearMs){
 return traffic.waitingDepartures.length>0||traffic.nextArrivalAt!=null&&traffic.nextArrivalAt<=at+clearMs+ROLLOUT_PRESSURE_MS;
}
export function chooseRollout(candidates,traffic,at,stand=null,gateDistance=()=>null,forceUrgent=false){
 const sorted=[...candidates].filter(e=>Number.isFinite(e.clearMs)&&Number.isFinite(e.durationMs)&&e.clearMs<=e.durationMs).sort((a,b)=>a.clearMs-b.clearMs||a.durationMs-b.durationMs||a.node-b.node);
 if(!sorted.length)return null;
 const fallback=sorted.filter(e=>!e.onwardAlternative),base=fallback.length?fallback:sorted;
 const first=base[0],urgent=forceUrgent||rolloutUrgent(traffic,at,first.clearMs);
 // First physically feasible rapid exit along the runway is preferred,
 // independent of an arbitrary time penalty relative to a 90° exit.
 // A concrete conflicting arrival deadline still takes precedence.
 const rapidCandidates=sorted.filter(e=>e.highSpeed).sort((a,b)=>(a.entryAlongM??a.rolloutM)-(b.entryAlongM??b.rolloutM)||a.clearMs-b.clearMs||a.durationMs-b.durationMs||a.node-b.node);
 const fits=e=>traffic.nextArrivalAt==null||at+e.clearMs+5000<traffic.nextArrivalAt;
 // A 90° exit may override rapid priority only when it actually makes
 // a concrete deadline that no verified rapid exit can make. If all
 // miss, the follower needs further sequencing or a missed approach.
 const baseRapid=rapidCandidates.filter(e=>base.includes(e));
 const rapid=baseRapid.find(fits)??(!base.some(fits)?baseRapid[0]:null);
 let selected=rapid??first,mode=urgent?"Expedite Vacate":"Normal Rollout",reason=rapid?"Preferred verified high-speed exit":urgent?"Following traffic requires earliest verified clearance":"Earliest verified exit";
 let taxiM=null;
 if(stand){
  const ranked=sorted.map(e=>({e,m:gateDistance(e)})).filter(x=>Number.isFinite(x.m)&&x.m>=0);
  const baseline=ranked.find(x=>x.e===first);
  if(!rapid&&!urgent&&baseline){
   const better=ranked.filter(x=>x.e.rolloutM>first.rolloutM+1&&x.e.clearMs<=first.clearMs+ROLLOUT_LONG_EXTRA_MS&&baseline.m-x.m>=ROLLOUT_GATE_GAIN_M&&(traffic.nextArrivalAt==null||at+x.e.clearMs+ROLLOUT_PRESSURE_MS<traffic.nextArrivalAt)).sort((a,b)=>a.m-b.m||a.e.clearMs-b.e.clearMs||a.e.node-b.e.node)[0];
   if(better){selected=better.e;mode="Long Rollout Permitted";reason="Later verified exit reduces mapped taxi distance to reserved stand";}
  }
  // With no traffic pressure prefer a reachable stand path over an exit
  // with no verified onward route, but only within the same bounded window.
  // A rapid exit is not useful if its verified footprint-clear endpoint
  // has no directed forward continuation to an available stand.
  // Keep rapid priority among reachable exits and never trade a concrete
  // traffic deadline for convenience. With no verified continuation, keep
  // the existing runway-clearing fallback rather than invent a taxi route.
  if(!urgent&&!ranked.some(x=>x.e===selected)){
   const alternatives=ranked.filter(x=>x.e.clearMs<=Math.max(first.clearMs,selected.clearMs)+ROLLOUT_LONG_EXTRA_MS&&(traffic.nextArrivalAt==null||at+x.e.clearMs+ROLLOUT_PRESSURE_MS<traffic.nextArrivalAt));
   const reachableRapid=rapidCandidates.map(e=>alternatives.find(x=>x.e===e)).find(Boolean);
   const alternative=reachableRapid??alternatives.sort((a,b)=>a.e.clearMs-b.e.clearMs||a.m-b.m||a.e.node-b.e.node)[0];
   if(alternative){selected=alternative.e;reason="Verified onward route to available stand";mode=selected.rolloutM>first.rolloutM+1?"Long Rollout Permitted":"Normal Rollout";}
  }
  taxiM=ranked.find(x=>x.e===selected)?.m??null;
 }
 return {exit:{...selected,startedAt:at},decision:{version:1,mode,reason,at,exitNode:selected.node,standId:stand?.id??null,standLabel:stand?.label??null,taxiM,predictedClearAt:at+selected.clearMs,predictedReleaseAt:at+selected.durationMs,...traffic,brakeMode:selected.brake?.mode??null,candidateCount:sorted.length,rapidCandidateCount:rapidCandidates.length,exitRef:selected.exitRef??null,highSpeed:!!selected.highSpeed,entrySpeedKt:selected.entrySpeedKt??null}};
}
