// Advisory availability only. Preserve every committed POE duty; do not
// pin registrations, write schedules, or dispatch aircraft from this module.
import {planProgressiveRotations} from "./progressiveRotation.js";
import {projectedTrialTails} from "./rollingAirlineTrial.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {sameCabin} from "./airlineCabins.js";
import {defaultCabin} from "./cabin.js";
import {makeRoutePattern,patternDateRows} from "./weeklyRoutePatterns.js";
const MIN=60000,DAY=86400000,WEEK=7*DAY;
const finite=Number.isFinite;
const turn=(p,id,m)=>turnaroundPrediction(id,[m],p.blockHistory||[],p.groundProfiles||[]).minutes*MIN;
const typeRoutes=(p,id)=>(p.routes||[]).filter(r=>r.enabled&&r.modelIds.includes(id));
// Use POE's existing planner for an airline not yet operating. Never
// substitute legacy dispatch or overwrite an active checkpoint.
export function routeAvailabilitySource(profile,view,now,{excludeIds=[],extend=false}={}){
 if(view?.active){
  const source={active:true,records:view.flights||[],tails:view.tails||[],until:view.plannedUntil??now,startedAt:view.startedAt,uncertain:!!(view.rewound||view.catchingUp)};
  if(!extend||source.uncertain||source.until>=now+WEEK||source.until<now)return source;
  try{
   const records=Object.fromEntries(source.records.map(r=>[r.routeId+":"+r.scheduled,r]));
   const projected=projectedTrialTails({cursor:view.at??now,tails:source.tails,records});
   const from=source.until,to=Math.min(now+WEEK+2*DAY,from+WEEK);
   const plan=planProgressiveRotations(profile,{cursor:from,flights:source.records},from,to,{projectedTails:projected,allowProjectedDelay:true,strictHub:true});
   return {...source,records:[...source.records,...plan.rows.map(r=>({...r,actual:{},availabilityProjection:true}))],until:to,observedUntil:source.until,projectedIds:new Set(projected.map(t=>t.id)),projectionIncomplete:projected.length<source.tails.length,projected:true};
  }catch{return source;}
 }
 if(!(profile.routes||[]).some(r=>r.enabled))return {active:false,records:[],tails:[],until:now+WEEK,uncertain:false};
 try{
  const result=planProgressiveRotations({...profile,routes:(profile.routes||[]).filter(r=>!excludeIds.includes(r.id))},null,now,now+WEEK,{strictHub:true,allowProjectedDelay:true});
  if(!extend)return {active:false,records:result.rows,tails:[],until:result.to,uncertain:false};
  const tailLast=new Map();for(const row of result.rows)if(row.aircraftId!=null)tailLast.set(row.aircraftId,row);
  const projectedTails=(profile.fleet||[]).map(a=>{const last=tailLast.get(a.id);return {id:a.id,airportId:last?.destinationId??a.location?.id,readyAt:Math.max(result.to,a.acquiredAt??now,last?.estimatedReady??now),previousRoute:last?.routeId??null,previousScheduled:last?.scheduled??null};});
  const next=planProgressiveRotations({...profile,routes:(profile.routes||[]).filter(r=>!excludeIds.includes(r.id))},{cursor:result.to,flights:result.rows},result.to,result.to+2*DAY,{projectedTails,strictHub:true,allowProjectedDelay:true});
  return {active:false,records:[...result.rows,...next.rows.map(r=>({...r,availabilityProjection:true}))],tails:[],until:next.to,uncertain:false,projected:true};
 }catch{return {active:false,records:[],tails:[],until:now,uncertain:true};}
}
export function aircraftHubWindows(profile,source,model,cabin,hub,now,end){
 const matching=(profile.fleet||[]).filter(a=>a.modelId===model.id&&(cabin==null||sameCabin(a.cabin??defaultCabin(model),cabin)));
 const routes=typeRoutes(profile,model.id),routeIds=new Set(routes.map(r=>r.id));
 const horizon=routes.length?Math.min(end,source.until):end;
 const unassigned=source.records.some(r=>routeIds.has(r.routeId)&&r.scheduled>=now&&r.scheduled<end&&r.aircraftId==null);
 let complete=!matching.length||!source.uncertain&&!unassigned;
 const windows=[];
 for(const a of matching){
  const t=source.tails.find(x=>x.id===a.id);
  const tailHorizon=source.projectedIds&&!source.projectedIds.has(a.id)?Math.min(horizon,source.observedUntil):horizon;
  if(tailHorizon<horizon)complete=false;
  if(source.uncertain||source.active&&(!t||t.phase==="Rotation blocked"||t.phase==="Ground movement"||t.tow)){complete=false;continue;}
  let airport=source.active?t.airportId:a.location?.id,ready=Math.max(now,a.acquiredAt??now),valid=true;
  const records=source.records.filter(r=>r.aircraftId===a.id);
  const completed=records.filter(r=>finite(r.actual?.IN)).sort((x,y)=>y.actual.IN-x.actual.IN)[0];
  if(completed&&completed.destinationId===airport)ready=Math.max(ready,completed.actual.IN+turn(profile,airport,model.id));
  const pending=records.filter(r=>r.actual?.IN==null&&r.scheduled<end).sort((x,y)=>(x.actual?.OUT??x.estimatedDeparture??x.scheduled)-(y.actual?.OUT??y.estimatedDeparture??y.scheduled));
  const running=source.active&&t.flightKey;
  // An in-progress rotation must have a credible projected arrival. A tail
  // with an overdue or blocked active movement is not treated as free.
  if(source.active&&(t.phase!=="Parked"&&!pending.length||t.arrivalServiceKey&&!completed&&!pending.length)){complete=false;continue;}
  const local=[];
  for(const d of pending){
   const nominal=d.estimatedDeparture??d.scheduled,start=d.actual?.OUT??Math.max(nominal,d.expectedDeparture??nominal);
   const arrival=d.estimatedArrival??d.scheduledArrival,estimatedFinish=d.estimatedReady??(finite(arrival)?arrival+turn(profile,d.destinationId,model.id):null);
   const finish=finite(estimatedFinish)?estimatedFinish+Math.max(0,start-nominal):null;
   if(!finite(start)||!finite(finish)||finish<=start||d.status==="Ground issue"||d.status==="blocked"||d.groundPreview?.stage==="Blocked"){valid=false;break;}
   const current=running===d.routeId+":"+d.scheduled||d.actual?.OUT!=null;
   if(current){
    if(finish<=now){valid=false;break;}
   }else{
    if(start<ready||airport!==d.originId){valid=false;break;}
    if(airport===hub&&start>ready)local.push({id:a.id,start:ready,end:Math.min(start,tailHorizon)});
   }
   airport=d.destinationId;ready=Math.max(ready,finish);
  }
  if(!valid){complete=false;continue;}
  if(airport===hub&&ready<tailHorizon)local.push({id:a.id,start:ready,end:tailHorizon});
  windows.push(...local.filter(w=>w.end>w.start));
 }
 return {windows,matching:matching.length,complete,horizon};
}
function futureRows(pattern,start,now){
 return patternDateRows(pattern,start).map(r=>r.departure<now?{departure:r.departure+WEEK,returnDeparture:r.returnDeparture+WEEK,ready:r.ready+WEEK}:r).sort((a,b)=>a.departure-b.departure);
}
function assignRows(rows,windows){
 const used=new Map(),assignments=[];
 for(const row of rows){
  const options=windows.filter(w=>w.start<=row.departure&&w.end>=row.ready&&(used.get(w.id)??-Infinity)<=row.departure).sort((a,b)=>a.end-b.end||a.id-b.id);
  const tail=options[0];if(tail)used.set(tail.id,row.ready);
  assignments.push({...row,aircraftId:tail?.id??null});
 }
 return assignments;
}
// Search exact requested slots first, then common departure-time shifts on
// the same weekdays (hourly plus exact known gap starts). Every shifted
// timetable retains its cyclic overlap bound and full return/turnaround.
export function findRouteWindows(pattern,start,now,pool){
 const base=futureRows(pattern,start,now),original=assignRows(base,pool.windows);
 const covered=rows=>rows.filter(r=>r.aircraftId!=null).length;
 let best={pattern,rows:original,shift:0};
 if(covered(original)<base.length&&pool.windows.length){
  const shifts=new Set(Array.from({length:47},(_,i)=>(i-23)*60));
  for(const w of pool.windows)for(const r of base){
   const diff=Math.ceil((w.start-r.departure)/MIN);
   if(Math.abs(diff)<1440)shifts.add(diff);
  }
  for(const shift of [...shifts].filter(Boolean).sort((a,b)=>Math.abs(a)-Math.abs(b)||a-b)){
   const starts=pattern.starts.map(s=>s+shift);
   if(starts.some((s,i)=>Math.floor(s/1440)!==Math.floor(pattern.starts[i]/1440)))continue;
   const candidate=makeRoutePattern(starts,pattern),rows=assignRows(futureRows(candidate,start,now),pool.windows);
   if(covered(rows)>covered(best.rows))best={pattern:candidate,rows,shift};
   if(covered(best.rows)===base.length)break;
  }
 }
 // A dated alternative for the first uncovered departure, even if a common
 // weekly shift cannot fit. Reserve no duty and don't claim weekly coverage.
 const missing=best.rows.find(r=>r.aircraftId==null);
 let next=null;
 if(missing){
  const span=pattern.cycleMinutes*MIN;
  for(const w of pool.windows){
   let at=Math.max(missing.departure,w.start,now);
   for(const r of best.rows.filter(r=>r.aircraftId===w.id).sort((a,b)=>a.departure-b.departure))if(at<r.ready&&at+span>r.departure)at=r.ready;
   if(at+span<=w.end&&(!next||at<next.departure))next={departure:at,returnDeparture:at+pattern.returnOffset*MIN,ready:at+span};
  }
 }
 const remaining=best.rows.filter(r=>r.aircraftId==null);
 // Existing matching aircraft count yields a safe structural lower bound.
 // For a complete dated screen, interval overlap of uncovered rotations gives
 // a sufficient additional dedicated fleet for this checked window only.
 const ends=[];for(const row of remaining){let i=ends.findIndex(t=>t<=row.departure);if(i<0)ends.push(row.ready);else ends[i]=row.ready;}
 const shortage=Math.max(0,pattern.fleetFloor-pool.matching);
 const complete=pool.matching===0||pool.complete&&best.rows.every(r=>r.ready<=(pool.horizon??Infinity));
 const additional=complete?Math.max(shortage,ends.length):shortage;
 return {...best,covered:covered(best.rows),requested:base.length,originalCovered:covered(original),matching:pool.matching,complete,next,additional};
}
