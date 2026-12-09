import {advanceLifecycle,applyLifecycleEvent} from "./progressiveLifecycle.js";
import {initProgressiveDay} from "./progressiveLifecycleLab.js";
import {prepareProgressiveGround,finishProgressivePushback} from "./progressiveGround.js";
export function initMappedProgressiveDay(scenario,initial,from,to){
 return initMappedProgressiveDayFromOccupancy(scenario,initial?.gateState?.occupied||[],from,to);
}
export function initMappedProgressiveDayFromOccupancy(scenario,occupied,from,to){
 const s=initProgressiveDay(scenario,from,to);
 s.groundMode="mapped-outbound-preview";
 s.initialStands=Object.fromEntries(occupied.filter(o=>(scenario.mappedAirports??[scenario.profile.homebase]).some(a=>a.id===o.airportId)).map(o=>[o.aircraftId,o.stand]));
 return s;
}
export function advanceMappedProgressiveDay(state,target,ctx){
 if(target<state.cursor)throw Error("Cannot rewind mapped lifecycle");
 let s=state;
 for(let guard=0;guard<100000;guard++){
  const events=s.tails.flatMap(t=>{
   const r=s.records[t.flightKey];if(!r||r.originId!==ctx.profile.homebase.id)return [];
   if(t.phase==="Ready for departure"&&!r.groundPreview)return [{tailId:t.id,at:Math.max(t.readyAt,r.scheduled),kind:"begin"}];
   if(t.phase==="Pushback"&&r.groundPreview?.stage==="Pushback")return [{tailId:t.id,at:r.groundPreview.endsAt,kind:"finish"}];
   return [];
  }).sort((a,b)=>a.at-b.at||a.tailId-b.tailId);
  const e=events[0],q=s.queue[0];
  if(q&&q.at<=target&&(!e||q.at<=e.at)){s=advanceLifecycle(s,q.at);continue;}
  if(!e||e.at>target)return advanceLifecycle(s,target);
  s=advanceLifecycle(s,e.at);
  const t=s.tails.find(t=>t.id===e.tailId),r=s.records[t.flightKey],route=ctx.profile.routes.find(x=>x.id===r.routeId);
  if(!route)throw Error("Missing dated route");
  const common={at:e.at,tailId:t.id,flightKey:t.flightKey};
  if(e.kind==="begin"){
   const g=prepareProgressiveGround(ctx,route,t.modelId,s.initialStands[t.id],e.at);
   if(g.stage==="Pushback")s=applyLifecycleEvent(s,{...common,kind:"OUT",mode:"pushback"});
   s.records[t.flightKey].groundPreview=g;
  }else{
   const g=finishProgressivePushback(ctx,route,t.modelId,r.groundPreview,e.at);
   s=applyLifecycleEvent(s,{...common,kind:"PUSHBACK_COMPLETE"});
   s.records[t.flightKey].groundPreview=g;
  }
 }
 throw Error("Mapped preview event limit");
}
