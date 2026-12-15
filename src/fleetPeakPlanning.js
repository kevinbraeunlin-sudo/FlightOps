// Advisory peak requirement across the entire hub network. Count a dated
// round trip once, from hub STD to return IN plus hub turnaround. Never
// assign a type to an ambiguous flexible rotation or alter actual duties.
import {getAircraft} from "./aircraft.js";
import {hubRotationPairs} from "./hubRotationPairs.js";
import {requiredWeekdayType,blockTimePrediction} from "./schedule.js";
import {turnaroundPrediction} from "./groundTiming.js";
import {flightKey,DAY,MIN} from "./dispatchConstants.js";
import {aircraftHubWindows} from "./routeAvailability.js";
import {departuresBetween} from "./scheduledFlights.js";
const finite=Number.isFinite;
export function peakIntervals(intervals,from,to){
 const edges=new Map([[from,0]]);
 for(const {start,end} of intervals){
  if(!finite(start)||!finite(end)||end<=start||end<=from||start>=to)continue;
  const a=Math.max(start,from),b=Math.min(end,to);
  edges.set(a,(edges.get(a)??0)+1);edges.set(b,(edges.get(b)??0)-1);
 }
 let busy=0,peak=0,at=from;
 for(const [t,delta] of [...edges].sort((a,b)=>a[0]-b[0])){
  if(t>=to)break;busy+=delta;if(busy>peak){peak=busy;at=t;}
 }
 return {peak,at};
}
export function fleetPeakReview(profile,source,from,to=from+7*DAY){
 const fleet=profile.fleet||[],byId=new Map(fleet.map(a=>[a.id,a])),records=new Map((source.records||[]).map(r=>[flightKey(r),r])),groups=new Map();
 const group=id=>{if(!groups.has(id))groups.set(id,{modelId:id,owned:0,intervals:[],missing:0,unknown:0});return groups.get(id);};
 for(const a of fleet)group(a.modelId).owned++;
 const pairs=hubRotationPairs(profile,from,to),seen=new Set();let flexible=0,unlinked=0,unconfirmed=0;
 const turn=(id,model)=>turnaroundPrediction(id,[model],profile.blockHistory||[],profile.groundProfiles||[]).minutes*MIN;
 for(const pair of pairs.outbound.values()){
  const {outbound:out,returnRoute:back,outScheduled:start,returnScheduled:returnAt,outKey,returnKey}=pair;
  if(seen.has(outKey)||start>=to)continue;
  seen.add(outKey);seen.add(returnKey);
  const a=records.get(outKey),b=records.get(returnKey);
  // No hypothetical carry-in before the first real planning/checkpoint.
  if(start<from&&!a&&!b)continue;
  if(start<from&&a?.aircraftId==null&&b?.aircraftId==null)continue;
  const allowed=out.modelIds.filter(id=>back.modelIds.includes(id)),strict=requiredWeekdayType(out,start)??(allowed.length===1?allowed[0]:null);
  const assigned=byId.get(a?.aircraftId??b?.aircraftId)?.modelId,id=strict??(allowed.includes(assigned)?assigned:null);
  if(!id||!getAircraft(id)){if(start>=from||returnAt>=from)flexible++;continue;}
  const g=group(id),block=back.blockMinutes??blockTimePrediction(back.origin,back.destination,[id],profile.blockHistory||[]).minutes;
  const nominal=returnAt+Math.ceil(block*MIN)+turn(back.destination.id,id);
  const expected=b?.actual?.IN!=null?b.actual.IN+turn(back.destination.id,id):finite(b?.estimatedReady)?b.estimatedReady+Math.max(0,(b.actual?.OUT??b.expectedDeparture??b.estimatedDeparture??returnAt)-(b.estimatedDeparture??returnAt)):nominal;
  const end=b?.actual?.IN!=null?expected:Math.max(nominal,expected);
  if(!finite(end)||end<=from)continue;
  g.intervals.push({start,end});
  const mismatch=a?.aircraftId!=null&&b?.aircraftId!=null&&a.aircraftId!==b.aircraftId||assigned&&strict&&assigned!==strict;
  const incompleteProjection=source.uncertain||((a?.availabilityProjection||b?.availabilityProjection)&&source.projectionIncomplete);
  if(!a||!b||incompleteProjection){g.unknown++;unconfirmed++;}
  else if(a.aircraftId==null||b.aircraftId==null||mismatch)g.missing++;
 }
 for(const {r,scheduled} of departuresBetween(profile.routes||[],from-1,to-1)){
  if(r.configuredAt>scheduled||seen.has(flightKey({routeId:r.id,scheduled})))continue;
  unlinked++;
 }
 const types=[...groups.values()].map(g=>{
  const {peak,at}=peakIntervals(g.intervals,from,to),model=getAircraft(g.modelId);
  const pool=model?aircraftHubWindows(profile,source,model,null,profile.homebase?.id,from,to):null;
  const free=pool?new Set(pool.windows.filter(w=>w.start<=at&&at<w.end).map(w=>w.id)).size:null;
  return {modelId:g.modelId,owned:g.owned,peak,at,reserve:g.owned-peak,missing:g.missing,unknown:g.unknown,knownHubFree:free,complete:!source.uncertain&&!source.projectionIncomplete&&source.until>=to&&!g.unknown&&!flexible&&!unlinked};
 }).sort((a,b)=>(getAircraft(a.modelId)?.name??a.modelId).localeCompare(getAircraft(b.modelId)?.name??b.modelId,undefined,{numeric:true}));
 return {from,to,types,flexible,unlinked,unconfirmed,uncertain:!!source.uncertain||source.until<to||!!source.projectionIncomplete};
}
