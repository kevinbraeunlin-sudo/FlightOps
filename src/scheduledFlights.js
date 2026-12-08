// Single source of dated schedule events for forecast and runtime.
import {DAY} from "./dispatchConstants.js";
import {localDepartureUtc,scheduleLocalParts,scheduleZone} from "./schedule.js";
export function departuresBetween(routes,from,to){
 const events=[];
 for(const r of routes||[]){if(!r.enabled)continue;const zone=scheduleZone(r),p=scheduleLocalParts(from,zone),q=scheduleLocalParts(to,zone),start=Date.UTC(p.year,p.month-1,p.day),end=Date.UTC(q.year,q.month-1,q.day);
 for(let day=start;day<=end;day+=DAY){const d=new Date(day);if(!r.days.includes((d.getUTCDay()+6)%7))continue;
 const scheduled=localDepartureUtc(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate(),r.departure,zone);
 if(scheduled!==null&&scheduled>from&&scheduled<=to)events.push({r,scheduled});
 }}
 return events.sort((a,b)=>a.scheduled-b.scheduled||a.r.id-b.r.id);
}
