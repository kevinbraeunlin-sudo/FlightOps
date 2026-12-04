import {onwardPossible} from "./dispatcher.js";
import {arrivalServiceTiming,turnaroundPrediction} from "./groundTiming.js";
export const DUTY_DAY=86400000;
const MIN=60000,DAY=DUTY_DAY;
const key=f=>f.routeId+":"+f.scheduled;
const code=a=>a?.iata||a?.icao||a?.ident||"—";
export function dutyRange(now,week=false){
 const day=Math.floor(now/DAY)*DAY;
 const start=week?day-((new Date(day).getUTCDay()+6)%7)*DAY:day;
 return {start,end:start+(week?7:1)*DAY};
}
// Read-only visualization. A record is a committed simulated assignment, not measured flight telemetry.
export function dutyIntervals(profile,aircraftId,rows,tail,range,now){
 const model=profile.fleet?.find(a=>a.id===aircraftId);
 if(!model)return [];
 const flights=[...new Map((rows||[]).filter(f=>f.aircraftId===aircraftId&&Number.isFinite(f.departure)&&Number.isFinite(f.arrival)&&f.arrival>f.departure).map(f=>[key(f),f])).values()].sort((a,b)=>a.departure-b.departure);
 const intervals=[];
 const add=(kind,start,end,f,source,label)=>{
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=range.start||start>=range.end)return;
  intervals.push({id:key(f)+":"+kind,kind,start,end,source,label,flight:f});
 };
 for(let i=0;i<flights.length;i++){
  const f=flights[i],next=flights[i+1],source=f.source==="record"?"record":"forecast",route=code(f.origin)+"–"+code(f.destination);
  const out=Math.max(0,Math.min(f.arrival-f.departure,f.groundDeparture?.durationMs||0));
  const inbound=f.groundArrival?.blocked?0:Math.max(0,Math.min(f.arrival-f.departure-out,f.groundArrival?.durationMs||0));
  add("taxi-out",f.departure,f.departure+out,f,source,"Pushback / taxi-out");
  add("flight",f.departure+out,f.arrival-inbound,f,source,route);
  add("taxi-in",f.arrival-inbound,f.arrival,f,source,"Taxi-in");
  if(f.groundArrival?.blocked){
   add("blocked",f.arrival,range.end,f,source,"Ground issue");
   continue;
  }
  const known=source==="record"&&tail?.last&&key(tail.last)===key(f)&&Number.isFinite(tail.readyAt);
  const full=turnaroundPrediction(f.destination.id,[model.modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes;
  const timing=arrivalServiceTiming(profile,model.modelId,full);
  // Only the current tail stores authoritative service type/deadline. Historical service is a retrospective estimate.
  const arrivalOnly=known?tail.service?.mode==="arrival":!onwardPossible(profile,model,f);
  const ready=known?tail.readyAt:f.arrival+(arrivalOnly?Math.min(full,timing.cleanupMinutes):full)*MIN;
  add(arrivalOnly?"arrival":"turnaround",f.arrival,ready,f,known?"record":"estimate",arrivalOnly?"Arrival service":"Turnaround");
  if(arrivalOnly&&next&&next.origin.id===f.destination.id){
   const prep=(known?tail.service.preparationMinutes:timing.preparationMinutes)*MIN;
   add("preparation",Math.max(ready,next.departure-prep),next.departure,f,"estimate","Departure preparation");
  }
 }
 return intervals.sort((a,b)=>a.start-b.start||a.end-b.end);
}
export function dutyConflicts(intervals){
 const sorted=[...intervals].sort((a,b)=>a.start-b.start);let active=null;const conflicts=[];
 for(const a of sorted){if(active&&a.start<active.end)conflicts.push([active.id,a.id]);if(!active||a.end>active.end)active=a;}
 return conflicts;
}
// Clip cross-midnight blocks and distinguish missing history from unallocated future time.
export function dutyDay(intervals,day,now,acquiredAt){
 const end=day+DAY,visible=intervals.filter(a=>a.start<end&&a.end>day).map(a=>({...a,from:Math.max(day,a.start),to:Math.min(end,a.end)}));
 const gaps=[];let cursor=day;
 const gap=(from,to)=>{
  const before=Math.min(to,Math.max(from,acquiredAt??from));
  if(before>from)gaps.push({from,to:before,label:"Not delivered"});
  const past=Math.min(to,Math.max(before,now));
  if(past>before)gaps.push({from:before,to:past,label:"Not recorded"});
  if(to>past)gaps.push({from:past,to,label:"Unallocated"});
 };
 for(const a of visible){if(a.from>cursor)gap(cursor,a.from);cursor=Math.max(cursor,a.to);}
 if(cursor<end)gap(cursor,end);
 return {visible,gaps};
}
