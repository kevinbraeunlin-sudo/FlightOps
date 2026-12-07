import {departuresBetween,flightStatus} from "./dispatcher.js";
import {scheduleLocalParts,blockTimePrediction} from "./schedule.js";
const HOUR=3600000;
const key=f=>f.routeId+":"+f.scheduled;
export function localDay(ms,zone){const p=scheduleLocalParts(ms,zone);return p.year+"-"+String(p.month).padStart(2,"0")+"-"+String(p.day).padStart(2,"0");}
// Display actual records, read-only forecast, and unmatched current schedule entries separately.
export function dailyOperations(profile,view,forecast,now,planned=null,boardZone=null){
 const zone=boardZone||profile.homebase?.zone||"UTC",day=localDay(now,zone),at=view?.active?view.at:now,records=new Map();
 const today=f=>localDay(f.scheduled,zone)===day;
 const routeMap=new Map((profile.routes||[]).map(r=>[r.id,r]));
 const planArrival=f=>{if(f.scheduledArrival!=null)return f.scheduledArrival;if(f.aircraftId!==null&&f.arrival!=null)return f.arrival-(f.departure-f.scheduled);const r=routeMap.get(f.routeId);return r?f.scheduled+(r.blockMinutes??blockTimePrediction(r.origin,r.destination,r.modelIds,profile.blockHistory||[]).minutes)*60000:null;};
 const arrivesToday=f=>{const t=planArrival(f);return t!==null&&localDay(t,zone)===day;};
 for(const f of view?.flights||[])if(today(f)||arrivesToday(f)||flightStatus(f,at)==="En route"||flightStatus(f,at)==="Delayed"||flightStatus(f,at)==="Ground issue")records.set(key(f),{...f,status:flightStatus(f,at),source:"record",today:today(f)});
 for(const t of view?.tails||[]){const f=t.last;if(f&&(t.status==="En route"||t.status==="Delayed"||t.status==="Ground issue")&&!records.has(key(f)))records.set(key(f),{...f,status:flightStatus(f,at),source:"record",today:today(f)});}
 for(const f of forecast||[])if((today(f)||arrivesToday(f))&&!records.has(key(f)))records.set(key(f),{...f,status:f.aircraftId===null?(hasTaxiOutIssue(f)?"Taxi unavailable":"No aircraft"):f.departure>f.scheduled?"Predicted delay":"Planned",source:"forecast",today:true});
 for(const {r,scheduled} of planned||departuresBetween(profile.routes,now-26*HOUR,now+26*HOUR)){
  const k=r.id+":"+scheduled;if(records.has(k)||localDay(scheduled,zone)!==day&&!arrivesToday({routeId:r.id,scheduled,aircraftId:null}))continue;
  records.set(k,{routeId:r.id,number:r.flightNumber,scheduled,departure:scheduled,arrival:null,aircraftId:null,origin:r.origin,destination:r.destination,source:"schedule",status:scheduled<=at?"Not recorded":"Awaiting assignment",reason:"",today:localDay(scheduled,zone)===day});
 }
 const rows=[...records.values()].map(f=>({...f,scheduledArrival:planArrival(f)})).sort((a,b)=>a.scheduled-b.scheduled||a.routeId-b.routeId);
 const issues=rows.filter(f=>["Unassigned","No aircraft","Delayed","Predicted delay","Ground issue","Waiting for taxi","Waiting for aircraft","Cancelled","Taxi unavailable"].includes(f.status)||f.gates?.status==="unavailable"||hasTaxiOutIssue(f));
 return {zone,day,rows,issues,counts:{today:rows.filter(f=>f.today).length,enroute:(view?.tails||[]).filter(t=>t.status==="En route").length,ready:(view?.tails||[]).filter(t=>t.status==="Parked").length,turnaround:(view?.tails||[]).filter(t=>t.status==="Turnaround").length}};
}
export function aircraftRotation(view,forecast,id,now){
 const rows=new Map();
 for(const f of view?.flights||[])if(f.aircraftId===id)rows.set(key(f),{...f,status:flightStatus(f,view.at),source:"record"});
 const last=view?.tails?.find(t=>t.id===id)?.last;if(last&&!rows.has(key(last)))rows.set(key(last),{...last,status:flightStatus(last,view.at),source:"record"});
 for(const f of forecast||[])if(f.aircraftId===id&&f.scheduled<=now+24*HOUR&&!rows.has(key(f)))rows.set(key(f),{...f,status:f.departure>f.scheduled?"Predicted delay":"Planned",source:"forecast"});
 return [...rows.values()].sort((a,b)=>a.scheduled-b.scheduled);
}

export function hasTaxiOutIssue(f){return typeof f?.reason==="string"&&f.reason.startsWith("Taxi-out");}

// A projected gate describes the aircraft at the event time, not its current stand.
// Never substitute today's parking position for a later rotation.
export function boardGate(f,arrival=false){
 const stand=f?.aircraftId!=null&&(f.source==="record"||f.source==="forecast")?(arrival?f.gates?.arrival:f.gates?.departure)||null:null;
 return {stand,estimated:!!stand&&f.source==="forecast",reserved:!!stand&&arrival&&f.source==="record"&&f.gates?.status==="reserved"};
}

export function boardStandLabel(stand){return !stand?"—":/^(?:way|node)\/\d+$/.test(stand.label)?"Unnumbered":stand.label;}

// Match the existing dispatcher preparation state to one dated flight, not merely a tail or flight number.
export function boardingDeparture(f,view){
 if(!view?.active||view.rewound||view.catchingUp||f?.source!=="forecast"||f.status!=="Planned"||f.aircraftId==null||f.gates?.status==="unavailable"||hasTaxiOutIssue(f))return false;
 const t=(view.tails||[]).find(t=>t.id===f.aircraftId),p=t?.preparation;
 return !!(t?.status==="Parked"&&p?.kind==="Departure prep"&&p.routeId===f.routeId&&p.scheduled===f.scheduled&&p.readyAt===f.departure&&Number.isFinite(view.at)&&view.at<p.readyAt&&view.at>=p.readyAt-30*60000);
}
