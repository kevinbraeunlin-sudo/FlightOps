// Read-only unified fleet presentation. Purchase location is never used
// as current position once an operating engine owns the aircraft.
import {getAircraft} from "./aircraft.js";
import {turnaroundCountdown} from "./turnaroundCountdown.js";
const key=r=>r.routeId+":"+r.scheduled;
export const fleetAirportCode=a=>a?.iata||a?.icao||a?.ident||"—";
export function fleetRows(profile,view,forecast,now,{poe=false}={}){
 const at=view?.at??now,active=!!view?.active,tailById=new Map((view?.tails||[]).map(t=>[t.id,t])),records=new Map(),projected=new Map();
 const markers=new Map();for(const m of view?.markers||[])if(!markers.has(m.id))markers.set(m.id,m);
 for(const r of view?.flights||[])if(r.aircraftId!=null){if(!records.has(r.aircraftId))records.set(r.aircraftId,new Map());records.get(r.aircraftId).set(key(r),r);}
 if(!poe&&!view?.rewound&&!view?.catchingUp)for(const r of forecast||[])if(r.aircraftId!=null){if(!projected.has(r.aircraftId))projected.set(r.aircraftId,new Map());projected.get(r.aircraftId).set(key(r),r);}
 return (profile.fleet||[]).map(a=>{
  const model=getAircraft(a.modelId),tail=active?tailById.get(a.id):null;
  const status=tail?.serviceLabel??tail?.phase??tail?.status??(active?"Status unavailable":a.acquiredAt>at?"Not delivered":poe?"Awaiting operations":"Parked");
  const airport=tail?tail.airport??null:active||a.acquiredAt>at?null:a.location;
  const record=records.get(a.id)??new Map(),predicted=projected.get(a.id)??new Map();
  if(tail?.last&&!record.has(key(tail.last)))record.set(key(tail.last),tail.last);
  const marker=markers.get(a.id);
  const airborne=tail?.phase==="Airborne"||tail?.status==="En route"&&(!marker||marker.airborne!==false);
  const category=!tail?(active||a.acquiredAt>at?"unknown":poe?"setup":"parked"):["Ground issue","Rotation blocked","Not delivered"].includes(status)?"issue":airborne?"airborne":status==="Parked"&&!tail.preparation?"parked":"ground";
  const current=tail?.last&&(poe?tail.last.actual?.OUT!=null&&tail.last.actual?.IN==null:tail.last.departure<=at&&tail.last.arrival>at)?tail.last:null;
  const duties=[];
  const committedKeys=new Set(record.keys());
  for(const [source,items] of [["record",record],["forecast",predicted]])for(const [k,r] of items){
   if(source==="forecast"&&committedKeys.has(k)||!Number.isFinite(r.scheduled)||["Cancelled","No aircraft","Ground issue"].includes(r.status))continue;
   if(poe?(r.actual?.OUT!=null||r.actual?.IN!=null||r.status==="blocked"||r.scheduled<at&&key(r)!==key(tail?.last??{})):(!Number.isFinite(r.departure)||r.departure<=at))continue;
   duties.push({...r,source,time:poe?r.scheduled:r.departure});
  }
  duties.sort((a,b)=>a.time-b.time||a.routeId-b.routeId);
  const stand=tail?.stand??null,turn=!poe?turnaroundCountdown(tail,at):null;
  return {aircraft:a,model,tail,status,category,airport,stand,current,next:duties[0]??null,duties,turn,at,location:airport?fleetAirportCode(airport):airborne?"En route":active?"Unknown":"—",checkpointStale:!!view?.rewound||!!view?.catchingUp};
 });
}
// The schedule picker needs only owned models and cabin configurations, not live duties.
export function groupOwnedAircraftTypes(fleet){
 const groups=new Map();
 for(const aircraft of fleet){const id=aircraft.modelId;if(!groups.has(id))groups.set(id,{id,model:getAircraft(id),aircraft:[]});groups.get(id).aircraft.push(aircraft);}
 return [...groups.values()].sort((a,b)=>(a.model?.name??a.id).localeCompare(b.model?.name??b.id,undefined,{numeric:true}));
}
export function summarizeFleet(rows){
 const groups=new Map();
 for(const r of rows){const key=r.aircraft.modelId;if(!groups.has(key))groups.set(key,{id:key,model:r.model,rows:[],parked:0,airborne:0,ground:0,issue:0,setup:0,unknown:0});const g=groups.get(key);g.rows.push(r);g[r.category]++;}
 return [...groups.values()].sort((a,b)=>(a.model?.name??a.id).localeCompare(b.model?.name??b.id,undefined,{numeric:true}));
}
export function filterFleet(rows,{query="",type="all",location="all",status="all",sort="registration"}={}){
 const q=query.trim().toLowerCase(),v=rows.filter(r=>(type==="all"||r.aircraft.modelId===type)&&(location==="all"||String(r.airport?.id??"none")===location)&&(status==="all"||r.category===status)&&[r.aircraft.registration,r.model?.name,r.model?.icao,r.airport?.name,r.airport?.icao,r.airport?.iata,r.location,r.status].join(" ").toLowerCase().includes(q));
 const compare={registration:()=>0,type:(a,b)=>(a.model?.name??a.aircraft.modelId).localeCompare(b.model?.name??b.aircraft.modelId),location:(a,b)=>a.location.localeCompare(b.location),status:(a,b)=>a.status.localeCompare(b.status),next:(a,b)=>(a.next?.time??Infinity)-(b.next?.time??Infinity)};
 return v.sort((a,b)=>(compare[sort]??compare.registration)(a,b)||a.aircraft.registration.localeCompare(b.aircraft.registration));
}
