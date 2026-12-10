// Read-only rotation presentation. A paired return is aligned to the
// outbound occurrence using existing timetable/turnaround validation.
import {nextOccurrence,rotationTypeTimings,validateReturnTiming,scheduleMetrics} from "./schedule.js";
import {getAircraft} from "./aircraft.js";
export function rotationPresentation(profile,legs,now,runtime){
 const first=legs[0],linked=legs.length===2&&legs[1].returnOfId===first.id&&legs[1].origin.id===first.destination.id&&legs[1].destination.id===first.origin.id;
 const history=profile.blockHistory||[],fleet=profile.fleet||[],records=Object.values(runtime?.lifecycle?.records??{});
 const entries=legs.map(r=>({route:r,next:nextOccurrence(r,now,history),metrics:scheduleMetrics(r,fleet,history)}));
 let turnaround=null,issue=null;
 if(linked){
  const timings=rotationTypeTimings(profile,first,legs[1].blockMinutes??null);
  if(timings.length)turnaround={min:Math.min(...timings.map(t=>t.minimum)),max:Math.max(...timings.map(t=>t.minimum)),timings,planned:null};
  if(first.enabled&&legs[1].enabled&&entries[0].next){
   try{
    const matched=validateReturnTiming(profile,first,legs[1],now);
    entries[1].next={departure:matched.departure,arrival:matched.arrival};
    if(turnaround)turnaround.planned=Math.round((matched.departure-entries[0].next.arrival)/60000);
   }catch(e){issue=String(e.message??e);entries[1].next=null;}
  }
 }
 for(const entry of entries){
  const r=entry.route,record=entry.next?records.find(x=>x.routeId===r.id&&x.scheduled===entry.next.departure&&x.originId===r.origin.id&&x.destinationId===r.destination.id):null;
  const tail=record?.aircraftId!=null?fleet.find(a=>a.id===record.aircraftId):null;
  // Never pick a sample tail and display its registration as assigned.
  const allowed=r.modelIds.map(id=>getAircraft(id)).filter(Boolean);
  entry.assignment=tail?{model:getAircraft(tail.modelId),tail,status:"Planned assignment"}:{model:null,tail:null,status:record?"No aircraft assigned":"Dynamic assignment"};
  entry.allowed=allowed;
 }
 return {linked,entries,turnaround,issue,status:legs.every(r=>r.enabled)?"Active":legs.some(r=>r.enabled)?"Partly active":"Inactive",weeklyLegs:legs.reduce((s,r)=>s+(r.enabled?r.days.length:0),0)};
}
