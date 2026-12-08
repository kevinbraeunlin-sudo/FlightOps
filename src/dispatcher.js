import {createFootprintPlanner} from "./footprintReservations.js";
import {createJunctionPlanner,planJunctionHold} from "./junctionReservations.js";
import {validateFlowPlans,updateFlowPlan,flowWindowAllowed,flowSelectionEnvironment} from "./runwayFlowPlan.js";
import {createRunwayPlanner,flightRunwayWindows,planRunwayHold} from "./runwayReservations.js";
import {taxiDirectionConflicts} from "./dynamicTaxiRouting.js";
import {followingDeparture} from "./followingDeparture.js";
import {observeTaxiOut,validateTaxiOutObservation} from "./taxiOutTiming.js";
import {EARLY_DEPARTURE_MS,earlyTurnaroundEligible,departureAttemptTimes} from "./departurePunctuality.js";
import {dispatchPresentation} from "./dispatchPresentation.js";
import {predictedTaxiTraffic} from "./groundTraffic.js";
import {operatingStandIds,operatingStandRank} from "./airportOperatingProfiles.js";
import {gateProfileStands,aircraftGateRule} from "./airportPreferences.js";
import {chooseGroundArrival,validateGroundArrival,groundArrivalPosition} from "./groundArrival.js";
import {planGroundDeparture,validateGroundDeparture,groundDeparturePosition} from "./groundMovement.js";
import {advanceGates,validateGateState,validateFlightGates,reconcileOnBlock,selectStand} from "./gatePlanning.js";
import {cruisePredictions,selectPerformanceRunways,performancePosition,validateMotionProfile,PERFORMANCE_VERSION} from "./flightPerformance.js";
import {flightTelemetry} from "./flightTelemetry.js";
import {validateRunwayPlan,lockRunways,plannedPosition,airportRunwayCandidates,airportRunwaySelection,bearing,rankedRunways} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
import {distanceNm,blockTimePrediction,localDepartureUtc,scheduleLocalParts,scheduleZone} from "./schedule.js";
import {turnaroundCountdown,departureCountdown,DEPARTURE_PREPARATION_MS} from "./turnaroundCountdown.js";
import {turnaroundPrediction,arrivalServiceTiming} from "./groundTiming.js";
import {validateHomebase} from "./homebase.js";
const MIN=60000,DAY=86400000,MAX_DAYS=7,HISTORY=500,DELAY=45*MIN;
const time=n=>Number.isSafeInteger(n)&&n>=Date.UTC(2000,0,1)-1&&n<=Date.UTC(2100,0,3);
const id=n=>Number.isSafeInteger(n)&&n>0;
const airport=a=>{const x=validateHomebase(a);if(!x)throw Error("Invalid dispatch airport");return x;};
export function startDispatch(profile,now){
 return {startedAt:now,cursor:now-1,tails:(profile.fleet||[]).map(a=>({id:a.id,location:a.location,readyAt:Math.max(now,a.acquiredAt),last:null})),flights:[]};
}
function validateFlight(x,ids){
 if(!x||!id(x.routeId)||typeof x.number!=="string"||!/^\d{1,4}[A-Z]?$/.test(x.number)||!time(x.scheduled)||!time(x.departure)||!time(x.arrival)||(x.departure<x.scheduled&&(x.aircraftId===null||x.departure<x.scheduled-EARLY_DEPARTURE_MS))||x.arrival<x.departure||x.departure-x.scheduled>DELAY||x.arrival-x.departure>1800*MIN||x.aircraftId!==null&&!ids.has(x.aircraftId)||typeof x.reason!=="string"||x.reason.length>120||x.aircraftId!==null&&x.arrival===x.departure)throw Error("Invalid dispatch flight");
 const flight={routeId:x.routeId,number:x.number,scheduled:x.scheduled,departure:x.departure,arrival:x.arrival,aircraftId:x.aircraftId,origin:airport(x.origin),destination:airport(x.destination),reason:x.reason,...(x.gates?{gates:validateFlightGates(x.gates)}:{}),...(x.runwayPlan?{runwayPlan:validateRunwayPlan(x.runwayPlan)}:{})};
 if(x.scheduledArrival!=null){if(!time(x.scheduledArrival)||x.scheduledArrival<x.scheduled||x.scheduledArrival-x.scheduled>1800*MIN)throw Error("Invalid scheduled arrival");flight.scheduledArrival=x.scheduledArrival;}
 if(x.groundDeparture)flight.groundDeparture=validateGroundDeparture(x.groundDeparture,{...flight,motionProfile:x.motionProfile});
 if(x.groundArrival)flight.groundArrival=validateGroundArrival(x.groundArrival,{...flight,motionProfile:x.motionProfile});
 if(x.motionProfile){if(!flight.runwayPlan?.departureLocked||!flight.runwayPlan?.arrivalLocked||x.aircraftId===null||flight.scheduledArrival==null)throw Error("Invalid locked performance flight");flight.motionProfile=validateMotionProfile(x.motionProfile,flight);}
 if(x.taxiOutObservation!=null)flight.taxiOutObservation=validateTaxiOutObservation(x.taxiOutObservation,flight);
 return flight;
}
export function validateDispatch(d,fleet){
 if(d==null)return null;
 if(!time(d.startedAt)||!time(d.cursor)||d.cursor<d.startedAt-1||!Array.isArray(d.tails)||d.tails.length>500||!Array.isArray(d.flights)||d.flights.length>HISTORY)throw Error("Invalid dispatcher state");
 const ids=new Set(fleet.map(a=>a.id)),seen=new Set();
 const tails=d.tails.map(t=>{if(!ids.has(t.id)||seen.has(t.id)||!time(t.readyAt))throw Error("Invalid dispatch tail");seen.add(t.id);const last=t.last==null?null:validateFlight(t.last,ids);if(last&&(last.aircraftId!==t.id||Math.min(last.scheduled,last.departure)>d.cursor||last.destination.id!==t.location?.id||t.readyAt<last.arrival||(last.taxiOutObservation?.takeoffAt??0)>d.cursor))throw Error("Invalid tail rotation");const service=t.service;if(service!=null&&(!last||service.mode!=="arrival"||!Number.isInteger(service.preparationMinutes)||service.preparationMinutes<0||service.preparationMinutes>720||!time(service.cleanupReadyAt)||service.cleanupReadyAt<last.arrival||service.cleanupReadyAt!==t.readyAt))throw Error("Invalid arrival service");return {id:t.id,location:airport(t.location),readyAt:t.readyAt,last,...(service?{service:{mode:"arrival",cleanupReadyAt:service.cleanupReadyAt,preparationMinutes:service.preparationMinutes}}:{})};});
 const flights=d.flights.map(x=>validateFlight(x,ids));if(flights.some(x=>Math.min(x.scheduled,x.departure)>d.cursor||(x.taxiOutObservation?.takeoffAt??0)>d.cursor)||new Set(flights.map(x=>x.routeId+":"+x.scheduled)).size!==flights.length)throw Error("Invalid dispatcher history");
 const result={startedAt:d.startedAt,cursor:d.cursor,tails,flights,...(d.gateState?{gateState:validateGateState(d.gateState,fleet)}:{}),...(d.flowPlans!=null?{flowPlans:validateFlowPlans(d.flowPlans)}:{})};
 if(d.assignmentPlan!=null){
  const plan=d.assignmentPlan;
  if(!time(plan.at)||plan.at>d.cursor||typeof plan.signature!=="string"||plan.signature.length>500000||!Array.isArray(plan.rows)||plan.rows.length>HISTORY)throw Error("Invalid assignment plan");
  const rows=plan.rows.map(x=>validateFlight(x,ids));
  if(rows.some(f=>f.aircraftId===null||f.taxiOutObservation||f.scheduled<=d.cursor||f.departure<=d.cursor||f.scheduled>plan.at+26*60*MIN)||new Set(rows.map(f=>f.routeId+":"+f.scheduled)).size!==rows.length)throw Error("Invalid future assignment");
  result.assignmentPlan={at:plan.at,signature:plan.signature,rows};
 }
 return result;
}
export function departuresBetween(routes,from,to){
 const events=[];
 for(const r of routes||[]){if(!r.enabled)continue;const zone=scheduleZone(r),p=scheduleLocalParts(from,zone),q=scheduleLocalParts(to,zone),start=Date.UTC(p.year,p.month-1,p.day),end=Date.UTC(q.year,q.month-1,q.day);
 for(let day=start;day<=end;day+=DAY){const d=new Date(day);if(!r.days.includes((d.getUTCDay()+6)%7))continue;
 const scheduled=localDepartureUtc(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate(),r.departure,zone);
 if(scheduled!==null&&scheduled>from&&scheduled<=to)events.push({r,scheduled});
 }}
 return events.sort((a,b)=>a.scheduled-b.scheduled||a.r.id-b.r.id);
}
// A near-term compatible departure is a provisional planning signal, not a tail reservation.
const SERVICE_WINDOW=4*60*MIN;
export function onwardPossible(profile,aircraft,flight,fullMinutes=0){
 const routes=(profile.routes||[]).filter(r=>r.enabled&&r.origin.id===flight.destination.id&&r.modelIds.includes(aircraft.modelId)&&(!Number.isFinite(getAircraft(aircraft.modelId)?.rangeNm)||distanceNm(r.origin,r.destination)<=getAircraft(aircraft.modelId).rangeNm));
 return departuresBetween(routes,flight.arrival-DELAY-1,flight.arrival+SERVICE_WINDOW).some(({scheduled})=>scheduled>=flight.arrival||scheduled+DELAY>=flight.arrival+fullMinutes*MIN);
}
function setArrivalService(profile,t,a,fullMinutes){
 if(!t.last||t.last.groundArrival?.blocked||t.service||onwardPossible(profile,a,t.last,fullMinutes))return;
 const timing=arrivalServiceTiming(profile,a.modelId,fullMinutes);
 const cleanupReadyAt=t.last.arrival+Math.min(fullMinutes,timing.cleanupMinutes)*MIN;
 t.readyAt=cleanupReadyAt;t.service={mode:"arrival",cleanupReadyAt,preparationMinutes:timing.preparationMinutes};
}
function readyForRoute(t,r){
 if(!t.service)return t.readyAt;
 return Math.max(t.readyAt,r.configuredAt??t.last.arrival)+t.service.preparationMinutes*MIN;
}
const flightKey=f=>f.routeId+":"+f.scheduled;
const assignmentSignature=p=>JSON.stringify(["stand-label-v2-early-turnaround-v1-following-v1-dynamics-v1-directional-v1-runway-v1-flow-v1-hold-v2-rotation-stand-v1-eddf-leadin-v4-drive-through-v1",(p.routes||[]).map(r=>[r.id,r.configuredAt,r.enabled,r.origin.id,r.destination.id,r.departure,r.days,r.modelIds,r.flightNumber,r.blockMinutes,r.motionMode,r.returnOfId,r.predecessorId]),(p.fleet||[]).map(a=>[a.id,a.modelId,a.acquiredAt])]);
function plannedForRoute(f,r){return !!r&&r.enabled&&r.flightNumber===f.number&&r.origin.id===f.origin.id&&r.destination.id===f.destination.id&&departuresBetween([r],f.scheduled-1,f.scheduled).length>0;}
export function savedAssignments(profile,now){
 const models=new Map((profile?.fleet||[]).map(a=>[a.id,a.modelId])),routes=new Map((profile?.routes||[]).map(r=>[r.id,r]));
 const committed=new Set((profile?.dispatch?.flights||[]).filter(f=>f.aircraftId!=null).map(flightKey));
 return (profile?.dispatch?.assignmentPlan?.rows||[]).filter(f=>f.scheduled>now&&f.departure>now&&!committed.has(flightKey(f))&&plannedForRoute(f,routes.get(f.routeId))&&routes.get(f.routeId).modelIds.includes(models.get(f.aircraftId)));
}
const aircraftWait=f=>f.aircraftId===null&&["No compatible aircraft at origin within 45 min","No eligible aircraft / range"].includes(f.reason);
const taxiWait=f=>f.aircraftId===null&&typeof f.reason==="string"&&f.reason.startsWith("Taxi-out blocked:");
const nextMinute=at=>(Math.floor(at/MIN)+1)*MIN;
function retryRoute(profile,f){
 const r=(profile.routes||[]).find(r=>r.id===f.routeId&&r.enabled&&r.origin.id===f.origin.id&&r.destination.id===f.destination.id&&r.flightNumber===f.number);
 return r&&departuresBetween([r],f.scheduled-1,f.scheduled).length?r:null;
}
export function advanceDispatch(profile,d,target,environment=null,skipGates=false){
 if(!d||target<d.cursor)return d;
 const until=Math.min(Math.floor(target),d.cursor+MAX_DAYS*DAY),fleet=profile.fleet||[],byId=new Map(fleet.map(a=>[a.id,a]));
 const tails=new Map(d.tails.map(t=>[t.id,{...t}]));
 for(const a of fleet)if(!tails.has(a.id))tails.set(a.id,{id:a.id,location:a.location,readyAt:Math.max(a.acquiredAt,d.cursor+1),last:null});
 // Recover older last-flight tails without altering immutable flight records or active departures.
 for(const t of tails.values())if(t.last&&t.last.arrival<=d.cursor&&!t.service&&byId.has(t.id))setArrivalService(profile,t,byId.get(t.id),Math.round((t.readyAt-t.last.arrival)/MIN));
 let flights=[...d.flights],gateState=d.gateState,gateCursor=d.cursor;
 const runwayTraffic=environment?.runwayOccupancy===true?createRunwayPlanner(environment.ground||{}):null;
 const afc=!!environment?.munichLab&&environment?.footprintReservations===true;
 const junctionTraffic=afc?createFootprintPlanner(environment.ground||{}):environment?.junctionReservations===true?createJunctionPlanner(environment.ground||{}):null;
 const flowPlans=environment?.stableRunwayFlow===true?(d.flowPlans||[]):[];
 if(flowPlans.length)environment={...environment,flowPlans};
 const flowAllowed=(f,perf,airportId=null)=>{
  if(!flowPlans.length)return true;
  for(const w of flightRunwayWindows(f,environment.ground||{},perf)){
   if(w.kind==="Crossing"||airportId!=null&&w.airportId!==airportId)continue;
   const plan=flowPlans.find(p=>p.airportId===w.airportId);if(!plan)continue;
   const operation=["Line-up","Takeoff"].includes(w.kind)?"departure":"arrival",flow=f.runwayPlan[operation]?.operatingFlow;
   if(!flowWindowAllowed(plan,flow,w.start,w.end))return false;
  }
  return true;
 };
 const groundEnabled=!!environment?.stands&&Object.keys(environment?.ground||{}).length>0;
 const syncGroundGates=at=>{const g=advanceGates(profile,{...d,cursor:gateCursor,gateState,tails:[...tails.values()]},flights,at,environment.stands);gateCursor=at;gateState=g.gateState;flights=flights.map(f=>g.byKey.get(f.routeId+":"+f.scheduled)||f);for(const t of tails.values())if(t.last)t.last=g.byKey.get(t.last.routeId+":"+t.last.scheduled)||t.last;};
 // Keep unassigned flights pending until the existing dispatch deadline.
 // Aircraft recovery is event-driven. Taxi retries are replayed in chronological
 // order within the same 45-minute window, using the loaded environment snapshot.
 // Newly encountered departures replay the window; already recorded failures
 // only retry at a new observed checkpoint within their original deadline.
 const compare=(a,b)=>a.attempt-b.attempt||a.scheduled-b.scheduled||a.r.id-b.r.id;
 const events=departuresBetween(profile.routes,d.cursor,until+EARLY_DEPARTURE_MS).flatMap(e=>departureAttemptTimes(e.r.id,e.scheduled,d.cursor,until).map(attempt=>({...e,attempt,retryKey:null}))).sort(compare);
 const committedKeys=new Set([...flights,...[...tails.values()].map(t=>t.last).filter(Boolean)].map(flightKey));
 const waiting=new Map(),queued=new Map();let eventIndex=-1;
 function enqueue(f,r,attempt){
  const k=flightKey(f);
  if(attempt>until||attempt>f.scheduled+DELAY||queued.has(k)&&queued.get(k)<=attempt)return;
  queued.set(k,attempt);
  const event={r,scheduled:f.scheduled,attempt,retryKey:k};
  let lo=eventIndex+1,hi=events.length;while(lo<hi){const mid=(lo+hi)>>1;if(compare(events[mid],event)<=0)lo=mid+1;else hi=mid;}events.splice(lo,0,event);
 }
 function planAircraftRetry(f,r,after){
  if(after>=f.scheduled+DELAY)return;
  const distance=distanceNm(r.origin,r.destination);let wake=Infinity;
  for(const t of tails.values()){
   const a=byId.get(t.id),m=getAircraft(a?.modelId);
   if(!a||!m||!r.modelIds.includes(a.modelId)||Number.isFinite(m.rangeNm)&&distance>m.rangeNm||t.location.id!==r.origin.id||t.last?.groundArrival?.blocked)continue;
   const at=Math.max(nextMinute(after),Math.ceil(a.acquiredAt/MIN)*MIN,t.last?nextMinute(t.last.arrival):0);
   if(Math.max(at,readyForRoute(t,r))<=f.scheduled+DELAY)wake=Math.min(wake,at);
  }
  if(Number.isFinite(wake))enqueue(f,r,wake);
 }
 function planTaxiRetry(f,r,after){
  if(environment&&after<f.scheduled+DELAY)enqueue(f,r,nextMinute(after));
 }
 function recordTaxiWait(r,scheduled,attempt,reason){
  const f={routeId:r.id,number:r.flightNumber,scheduled,departure:scheduled,arrival:scheduled,aircraftId:null,origin:r.origin,destination:r.destination,reason};
  flights.push(f);waiting.set(flightKey(f),{f,r});planTaxiRetry(f,r,attempt);
 }
 for(const f of flights){
  if(f.scheduled>d.cursor||until<=d.cursor||d.cursor>=f.scheduled+DELAY||!aircraftWait(f)&&!taxiWait(f))continue;
  const r=retryRoute(profile,f);if(!r)continue;
  waiting.set(flightKey(f),{f,r});
  if(aircraftWait(f))planAircraftRetry(f,r,d.cursor);
  // A failure already recorded at a previous checkpoint is historical evidence.
  // A new environment cannot prove it was cleared before the current observation.
  else if(environment&&until<=f.scheduled+DELAY)enqueue(f,r,until);
 }
 for(eventIndex=0;eventIndex<events.length;eventIndex++){
 const {r,scheduled,attempt,retryKey}=events[eventIndex];let retry=null;
 if(retryKey){if(queued.get(retryKey)!==attempt)continue;queued.delete(retryKey);retry=waiting.get(retryKey)?.f;if(!retry)continue;waiting.delete(retryKey);flights=flights.filter(f=>flightKey(f)!==retryKey);}

 const early=attempt<scheduled;
 if(!retryKey&&committedKeys.has(r.id+":"+scheduled))continue;
 const previousAssignment=(d.assignmentPlan?.rows||[]).find(f=>f.routeId===r.id&&f.scheduled===scheduled&&f.number===r.flightNumber&&f.origin.id===r.origin.id&&f.destination.id===r.destination.id)?.aircraftId;
 const earlyAllowed=t=>t.location.id===r.origin.id&&r.modelIds.includes(byId.get(t.id)?.modelId)&&(previousAssignment==null||previousAssignment===t.id)&&earlyTurnaroundEligible(t,scheduled,attempt,r.configuredAt);
 if(early&&![...tails.values()].some(earlyAllowed))continue;
 if(groundEnabled)syncGroundGates(Math.max(gateCursor,attempt-1));
 const distance=distanceNm(r.origin,r.destination);
 const eligible=[...tails.values()].filter(t=>{const a=byId.get(t.id),m=getAircraft(a?.modelId);return a&&(!environment?.munichLab||environment.munichLab.assignments[r.id]===a.id)&&a.acquiredAt<=attempt&&r.modelIds.includes(a.modelId)&&m&&(!Number.isFinite(m.rangeNm)||distance<=m.rangeNm);});
 const linked=r.predecessorId??r.returnOfId??null;
 const candidates=eligible.filter(t=>(!early||earlyAllowed(t))&&t.location.id===r.origin.id&&!t.last?.groundArrival?.blocked&&readyForRoute(t,r)<=scheduled+DELAY&&(!t.last||t.last.arrival<=attempt));
 // Prefer the previous linked leg but permit a compatible aircraft swap.
 const departureSelection=airportRunwaySelection(r.origin,bearing(r.origin,r.destination),"departure",environment,profile),arrivalSelection=airportRunwaySelection(r.destination,bearing(r.origin,r.destination),"arrival",environment,profile);
 const preferredDeparture=new Set(gateProfileStands(profile,r.origin.id,r.id,"departure"));
 const atFlowStand=t=>{const standId=gateState?.occupied.find(o=>o.aircraftId===t.id&&o.airportId===r.origin.id)?.stand.id;return departureSelection.runways.some(rw=>operatingStandIds(profile,r.origin.id,"departure",rw,byId.get(t.id)?.modelId).includes(standId));};
 const atPreferredStand=t=>preferredDeparture.has(gateState?.occupied.find(o=>o.aircraftId===t.id&&o.airportId===r.origin.id)?.stand.id);

  candidates.sort((a,b)=>Number(b.id===previousAssignment)-Number(a.id===previousAssignment)||Math.max(scheduled,readyForRoute(a,r))-Math.max(scheduled,readyForRoute(b,r))||Number(atPreferredStand(b))-Number(atPreferredStand(a))||Number(atFlowStand(b))-Number(atFlowStand(a))||Number(b.last?.routeId===linked&&linked!==null)-Number(a.last?.routeId===linked&&linked!==null)||a.id-b.id);
 const originData=environment?.ground?.[r.origin.id],usePerformance=r.motionMode==="performance"||(r.motionMode==null&&environment?.speedBasedDefault);
 let t=null,a=null,departure=scheduled,block=0,arrival=scheduled,runwayPlan=null,motion=null,ground=null,stand=null,inbound=null,blockedReason="";
 for(const candidate of candidates){
  const model=byId.get(candidate.id),dep=Math.max(attempt,readyForRoute(candidate,r)),minutes=r.blockMinutes??blockTimePrediction(r.origin,r.destination,[model.modelId],profile.blockHistory||[]).minutes;
  if(dep>scheduled+DELAY)continue;
  const timedEnvironment=flowSelectionEnvironment(environment,dep+10*MIN,dep+minutes*MIN);
  const departureSelection=airportRunwaySelection(r.origin,bearing(r.origin,r.destination),"departure",timedEnvironment,profile,model.modelId),arrivalSelection=airportRunwaySelection(r.destination,bearing(r.origin,r.destination),"arrival",timedEnvironment,profile,model.modelId);
  if(environment&&(departureSelection.restricted&&!departureSelection.runways.length||arrivalSelection.restricted&&!arrivalSelection.runways.length)){const isDeparture=departureSelection.restricted&&!departureSelection.runways.length,s=isDeparture?departureSelection:arrivalSelection,airport=isDeparture?r.origin:r.destination,op=isDeparture?"DEP":"ARR";
   const wind=s.wind?.direction!=null?" wind "+s.wind.direction+"/"+Math.round(s.wind.speedKt)+"kt":"";
   const allowed=s.allowedEnds?.length?" allowed "+s.allowedEnds.join(","):s.configuredFlows?.length?" profiles "+s.configuredFlows.join(","):"";
   blockedReason=("Taxi-out blocked: "+(airport.icao||airport.iata||airport.ident)+" "+op+" flow "+(s.flow||"none")+": "+(s.block||"runway unavailable")+wind+allowed).slice(0,120);continue;}
  let plan=usePerformance?selectPerformanceRunways(r.origin,r.destination,timedEnvironment,profile,model.modelId):null;
  let perf=plan?cruisePredictions(r.origin,r.destination,model.modelId,plan)[0]:null,g=null,incoming=null;
  const parked=gateState?.occupied.find(o=>o.aircraftId===candidate.id&&o.airportId===r.origin.id)?.stand||null;
  if(environment?.munichLab?.airportId===r.origin.id&&!parked?.position){blockedReason="Taxi-out blocked: no mapped "+(environment.munichLab.airportCode||"Munich")+" stand · test";continue;}
  if(plan&&originData&&parked){
   for(const runway of [...departureSelection.runways].sort((a,b)=>operatingStandRank(profile,r.origin.id,"departure",b,parked.id,model.modelId)-operatingStandRank(profile,r.origin.id,"departure",a,parked.id,model.modelId))){
    const traffic=afc?[]:predictedTaxiTraffic(flights,r.origin.id,model.id,environment?.corridorReservations===true?originData:null);
    const planned=planGroundDeparture(originData,profile,r.origin.id,model.modelId,parked,runway,null,r.id,traffic,dep,environment?.taxiDynamicsVersion??0,!afc&&environment?.dynamicTaxiRouting===true);
    if(!planned){
     // A pre-existing traffic record is not proof of a traffic conflict.
     // Check the cached unrestricted mapped route before reporting congestion.
     if(!afc&&environment?.dynamicTaxiRouting&&traffic.length&&planGroundDeparture(originData,profile,r.origin.id,model.modelId,parked,runway,null,r.id,null,null,environment?.taxiDynamicsVersion??0,false))blockedReason="Taxi-out blocked: opposing or unknown-direction traffic · wait at gate";
     continue;
    }
    let control=!afc&&environment.followingTraffic===true?followingDeparture(planned.ground,dep,r.origin,planned.runway,model.id,flights,originData):{ground:planned.ground};
    if(!control.ground){blockedReason="Taxi-out blocked: following traffic · wait at gate";continue;}
    if(!afc&&environment?.dynamicTaxiRouting&&taxiDirectionConflicts(control.ground,traffic,dep).length){blockedReason="Taxi-out blocked: opposing or unknown-direction traffic · wait at gate";continue;}
    const adjusted={...plan,departure:planned.runway},next=cruisePredictions(r.origin,r.destination,model.modelId,adjusted)[0];
    const candidateFlight={aircraftId:model.id,origin:r.origin,destination:r.destination,departure:dep,runwayPlan:adjusted,motionProfile:{modelId:model.modelId},groundDeparture:control.ground};
    // Resolve junction and runway reservations together. A stop changes all
    // downstream timings, so re-check both after every change, then directions,
    // following traffic and flow. No previously committed flight is rewritten.
    let resolved=control.ground,failed="";
    for(let round=0;round<8;round++){
     const hitJ=junctionTraffic?.check(resolved,dep,r.origin.id,model.id,flights);
     const hitR=next&&runwayTraffic?.check({...candidateFlight,groundDeparture:resolved},flights,next,r.origin.id);
     if(!hitJ&&!hitR)break;
     const base=resolved.trafficControl?planned.ground:resolved;
     if(hitJ&&(!hitR||hitJ.candidate.start<=hitR.candidate.start)){
      resolved=planJunctionHold(base,dep,r.origin.id,model.id,flights,junctionTraffic,originData);
      if(!resolved){failed=afc?"aircraft protection conflict":"taxi junction reserved";break;}
     }else{
      resolved=environment.runwayHolding===true?planRunwayHold({...candidateFlight,groundDeparture:base},flights,next,runwayTraffic,originData):null;
      if(!resolved){failed="runway reserved";break;}
     }
    }
    if(!resolved||failed||junctionTraffic?.check(resolved,dep,r.origin.id,model.id,flights)||next&&runwayTraffic?.check({...candidateFlight,groundDeparture:resolved},flights,next,r.origin.id)){
     blockedReason="Taxi-out blocked: "+(failed||(afc?"runway reserved / aircraft protection conflict":"runway reserved / taxi junction reserved"))+" · no safe mapped holding slot · wait at gate";continue;
    }
    if(resolved!==control.ground&&!afc&&environment.followingTraffic===true){
     const checked=followingDeparture(resolved,dep,r.origin,planned.runway,model.id,flights,originData).ground;
     if(!checked||junctionTraffic?.check(checked,dep,r.origin.id,model.id,flights)||next&&runwayTraffic?.check({...candidateFlight,groundDeparture:checked},flights,next,r.origin.id)){blockedReason="Taxi-out blocked: following traffic · wait at gate";continue;}
     resolved=checked;
    }
    if(!afc&&environment?.dynamicTaxiRouting&&taxiDirectionConflicts(resolved,traffic,dep).length){blockedReason="Taxi-out blocked: opposing or unknown-direction traffic · wait at gate";continue;}
    if(next&&!flowAllowed({...candidateFlight,groundDeparture:resolved},next,r.origin.id)){blockedReason="Taxi-out blocked: planned runway flow transition · wait at gate";continue;}
    control={ground:resolved};
    if(next&&next.durationMs+control.ground.durationMs<=1800*MIN){plan=adjusted;perf=next;g=control.ground;break;}
   }
  }
  if(environment&&plan&&parked?.position&&!g){if(!blockedReason.includes("wait at gate"))blockedReason=(!originData?"Taxi-out blocked: local infrastructure missing at "+r.origin.ident:"Taxi-out blocked: no connected permitted departure path from "+parked.label).slice(0,120);continue;}
  // Do not knowingly send a new detailed flight to an unmapped destination.
  // Keep the existing retry window and the already-committed flight history.
  if(perf&&environment?.ground&&(plan?.arrival||environment.requireMappedArrival)&&!environment.ground[r.destination.id]){
   blockedReason=("Taxi-out blocked: destination "+r.destination.ident+" infrastructure not downloaded").slice(0,120);continue;
  }
  if(perf&&environment?.requireMappedArrival&&!plan?.arrival){
   blockedReason=("Taxi-out blocked: destination "+r.destination.ident+" runway data unavailable").slice(0,120);continue;
  }
  if(perf&&plan?.arrival&&environment?.ground){
   for(const runway of arrivalSelection.runways){
    const adjusted={...plan,arrival:runway},base=cruisePredictions(r.origin,r.destination,model.modelId,adjusted)[0];
    if(!base)continue;
    const traffic=afc?[]:predictedTaxiTraffic(flights,r.destination.id,model.id,environment?.corridorReservations===true?environment.ground[r.destination.id]:null),dynamic=!afc&&environment?.dynamicTaxiRouting===true;
    // Check the likely next rotation before committing a destination gate.
    // This is a geometry feasibility test, not a reservation of a future taxi slot.
    let rejectedOnward=false;
    const choose=at=>{
     const checkStand=environment?.rotationStandFeasibility===true?((stand,path)=>{
      const onBlock=at+path.durationMs;
      const turn=turnaroundPrediction(r.destination.id,[model.modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes;
      const ready=onBlock+turn*MIN;
      const nextRoutes=(profile.routes||[]).filter(q=>q.enabled&&q.origin.id===r.destination.id&&q.modelIds.includes(model.modelId)&&(!Number.isFinite(getAircraft(model.modelId)?.rangeNm)||distanceNm(q.origin,q.destination)<=getAircraft(model.modelId).rangeNm));
      const nextEvents=departuresBetween(nextRoutes,Math.max(onBlock-DELAY,ready-DELAY)-1,Math.max(ready,onBlock)+SERVICE_WINDOW);
      const linked=nextEvents.filter(e=>(e.r.predecessorId??e.r.returnOfId)===r.id);
      const next=(linked.length?linked:nextEvents)[0];
      if(!next)return true;
      const future=flowSelectionEnvironment(environment,Math.max(next.scheduled,ready)+10*MIN,onBlock);
      const ends=airportRunwaySelection(r.destination,bearing(next.r.origin,next.r.destination),"departure",future,profile,model.modelId).runways;
      // A weather/flow restriction is not a permanent stand connectivity result.
      if(!ends.length)return true;
      const ok=ends.some(end=>!!planGroundDeparture(environment.ground[r.destination.id],profile,r.destination.id,model.modelId,stand,end,null,next.r.id,null,null,environment?.taxiDynamicsVersion??0,false));
      if(!ok)rejectedOnward=true;
      return ok;
     }):null;
     return chooseGroundArrival(environment.ground[r.destination.id],profile,r.destination,model,runway,{...(gateState||{}),stands:environment.stands?.[r.destination.id]||[]},at,r.id,traffic,r.id+":"+scheduled,environment?.taxiDynamicsVersion??0,dynamic,checkStand);
    };
    let path=choose(dep+base.durationMs+(g?.durationMs||0)),next=cruisePredictions(r.origin,r.destination,model.modelId,adjusted,path)[0];
    // Verify against the final calculated taxi-in start, not the initial estimate.
    if(dynamic&&next&&!path.blocked&&taxiDirectionConflicts(path,traffic,dep+(g?.durationMs||0)+next.durationMs).length){
     path=choose(dep+(g?.durationMs||0)+next.durationMs);next=cruisePredictions(r.origin,r.destination,model.modelId,adjusted,path)[0];
     if(!next||path.blocked||taxiDirectionConflicts(path,traffic,dep+(g?.durationMs||0)+next.durationMs).length)continue;
    }
    if(path.blocked&&rejectedOnward){blockedReason=("Taxi-out blocked: destination "+r.destination.ident+" has no arrival stand with mapped onward departure · wait at gate").slice(0,120);continue;}
    if(!next||next.durationMs+(g?.durationMs||0)+(path.durationMs||0)>1800*MIN)continue;
    if(!path.blocked&&junctionTraffic?.check(path,dep+(g?.durationMs||0)+next.durationMs,r.destination.id,model.id,flights,true)){blockedReason="Taxi-out blocked: destination "+(afc?"aircraft protection conflict":"taxi junction reserved")+" · wait at gate";continue;}
    if(!path.blocked&&!flowAllowed({aircraftId:model.id,origin:r.origin,destination:r.destination,departure:dep,runwayPlan:adjusted,motionProfile:{modelId:model.modelId},groundDeparture:g,groundArrival:path},next,r.destination.id)){blockedReason="Taxi-out blocked: destination flow transition · wait at gate";continue;}
    if(!path.blocked&&runwayTraffic?.check({aircraftId:model.id,origin:r.origin,destination:r.destination,departure:dep,runwayPlan:adjusted,motionProfile:{modelId:model.modelId},groundDeparture:g,groundArrival:path},flights,next,r.destination.id)){blockedReason="Taxi-out blocked: destination runway reserved · wait at gate";continue;}
    if(!incoming||!path.blocked){plan=adjusted;perf=next;incoming=path;}
    if(!path.blocked)break;
   }
  }
  if(perf&&plan?.arrival&&environment?.ground&&(!incoming||incoming.blocked)){
   if(!blockedReason.includes("wait at gate"))blockedReason=("Taxi-out blocked: destination "+r.destination.ident+" has no connected compatible arrival stand / runway exit").slice(0,120);continue;
  }
  // Do not launch a new flight into a configured airport without an eligible stand.
  // Already committed arrivals and already parked tails retain their positions.
  if(environment&&aircraftGateRule(profile,r.destination.id,model.modelId)){
   const eligibleStand=incoming?!incoming.blocked:selectStand(profile,r.destination.id,model.id,dep+minutes*MIN,environment.stands?.[r.destination.id]||[],gateState?.occupied||[],gateState?.reservations||[],[],null,dep,r.id);
   if(!eligibleStand){blockedReason=("Taxi-out blocked: no available permitted "+model.modelId+" arrival stand at "+r.destination.ident).slice(0,120);continue;}
  }
  const total=perf?.durationMs+(g?.durationMs||0)+(incoming?.durationMs||0);
  if(environment?.munichLab&&(r.origin.id===environment.munichLab.airportId&&!g||r.destination.id===environment.munichLab.airportId&&(!incoming||incoming.blocked)||!perf)){blockedReason="Taxi-out blocked: mapped "+(environment.munichLab.airportCode||"Munich")+" performance unavailable · test";continue;}
  if(perf&&!flowAllowed({aircraftId:model.id,origin:r.origin,destination:r.destination,departure:dep,runwayPlan:plan,motionProfile:{modelId:model.modelId},groundDeparture:g,groundArrival:incoming},perf)){blockedReason="Taxi-out blocked: planned runway flow transition · wait at gate";continue;}
  if(perf&&runwayTraffic?.check({aircraftId:model.id,origin:r.origin,destination:r.destination,departure:dep,runwayPlan:plan,motionProfile:{modelId:model.modelId},groundDeparture:g,groundArrival:incoming},flights,perf)){blockedReason="Taxi-out blocked: runway reserved · wait at gate";continue;}
  if(environment&&parked?.position&&plan&&!(total>0&&total<=1800*MIN)){blockedReason="Taxi-out blocked: performance plan unavailable";continue;}
  t=candidate;a=model;departure=dep;block=minutes;arrival=departure+block*MIN;runwayPlan=plan;motion=perf;ground=g;stand=parked;inbound=incoming;break;
 }
 if(early&&!t)continue;
 if(!t&&blockedReason){recordTaxiWait(r,scheduled,attempt,blockedReason);continue;}
 const duration=motion?.durationMs+(ground?.durationMs||0)+(inbound?.durationMs||0);
 if(motion&&duration>0&&duration<=1800*MIN)arrival=departure+duration;
 const useMotion=!!motion&&arrival===departure+duration;
 if(t&&environment&&stand?.position&&runwayPlan&&!useMotion){if(early)continue;recordTaxiWait(r,scheduled,attempt,"Taxi-out blocked: performance plan unavailable");continue;}
 let x={routeId:r.id,number:r.flightNumber,scheduled,departure,arrival,aircraftId:t?.id??null,origin:r.origin,destination:r.destination,reason:t?"":eligible.length?"No compatible aircraft at origin within 45 min":"No eligible aircraft / range"};
 if(useMotion)x={...x,scheduledArrival:scheduled+block*MIN,runwayPlan,motionProfile:{version:PERFORMANCE_VERSION,modelId:a.modelId,cruiseFt:motion.cruiseFt},...(ground?{groundDeparture:ground,gates:{departure:stand,arrival:null,status:"pending"}}:environment?.ground?{reason:departure>scheduled?"Taxi-out not modeled for delayed dispatch":!originData?"Taxi-out estimated: departure airport data not loaded":!runwayPlan?.departure?"Taxi-out estimated: departure runway unavailable":!stand?"Taxi-out estimated: no assigned departure stand":"Taxi-out estimated: no usable path from "+stand.label+" to RWY "+runwayPlan.departure.ident}:{})};
 if(useMotion&&inbound){
  x={...x,groundArrival:inbound,gates:{departure:stand,arrival:inbound.stand||null,status:inbound.blocked?"unavailable":"reserved"}};
  if(!inbound.blocked){gateState=gateState||{occupied:[],reservations:[]};gateState={...gateState,reservations:[...gateState.reservations,{aircraftId:t.id,airportId:r.destination.id,stand:inbound.stand,routeId:r.id,scheduled,eta:arrival}]};}
 }
 else if(!useMotion&&t&&environment)x={...x,runwayPlan:{departureLocked:false,arrivalLocked:false,departure:null,arrival:null}};
 if(t){const turn=turnaroundPrediction(r.destination.id,[a.modelId],profile.blockHistory||[],profile.groundProfiles||[]).minutes;t.location=r.destination;t.readyAt=arrival+turn*MIN;t.last=x;delete t.service;setArrivalService(profile,t,a,turn);}
 flights.push(x);committedKeys.add(flightKey(x));
 if(aircraftWait(x)&&attempt<scheduled+DELAY){waiting.set(flightKey(x),{f:x,r});planAircraftRetry(x,r,attempt);}
 if(t)for(const {f:pending,r:pendingRoute} of waiting.values())if(aircraftWait(pending)&&pendingRoute.origin.id===t.location.id)planAircraftRetry(pending,pendingRoute,attempt);
 }
 const finalizeFlight=f=>{const locked=lockRunways(f,until,environment,profile,byId.get(f.aircraftId)?.modelId);return skipGates?locked:observeTaxiOut(locked,until);};
 flights=flights.map(finalizeFlight);
 if(groundEnabled)syncGroundGates(until);
 let updated=flights;
 if(!groundEnabled&&!skipGates&&environment?.stands){const projection=advanceDispatch(profile,{startedAt:d.startedAt,cursor:until,tails:[...tails.values()],flights:updated.slice(-HISTORY)},until+20*MIN,environment,true);const g=advanceGates(profile,d,updated,until,environment.stands,projection.flights);gateState=g.gateState;updated=updated.map(f=>g.byKey.get(f.routeId+":"+f.scheduled)||f);}
 updated=updated.sort((a,b)=>a.scheduled-b.scheduled||a.routeId-b.routeId).slice(-HISTORY);
 const byFlight=new Map(updated.map(f=>[f.routeId+":"+f.scheduled,f]));
 for(const t of tails.values())if(t.last)t.last=byFlight.get(t.last.routeId+":"+t.last.scheduled)||finalizeFlight(t.last);
 gateState=reconcileOnBlock(gateState,[...tails.values()],until);
 const result={startedAt:d.startedAt,cursor:until,tails:[...tails.values()],flights:updated,...(gateState?{gateState}:{}),...(d.flowPlans!=null?{flowPlans:d.flowPlans}:{})};
 if(environment?.stableRunwayFlow===true&&!skipGates){
  const plans=[];
  for(const pref of profile.airportPreferences||[]){
   const configs=pref.operatingConfigurations||[];if(configs.length<2)continue;
   const airportId=pref.airportId,ends=rankedRunways(environment.runways?.[airportId],null,0),flows=configs.map(c=>({code:c.flow,heading:ends.find(r=>r.ident.slice(0,2)===c.flow)?.heading??Number(c.flow)*10}));
   const old=flowPlans.find(p=>p.airportId===airportId);
   const next=updateFlowPlan(old,{airportId,flows,wind:environment.winds?.[airportId],wall:environment.wall,now:until,drainUntil:()=>{
    // Existing locked flights are not rerouted; drain all committed runway windows at this airport.
    let last=until;for(const f of flights){if(f.aircraftId==null||f.arrival+MIN<until||f.origin.id!==airportId&&f.destination.id!==airportId)continue;
     for(const w of flightRunwayWindows(f,environment.ground||{}))if(w.airportId===airportId)last=Math.max(last,w.end);
    }return last;
   }});if(next)plans.push(next);
  }
  if(plans.length||d.flowPlans!=null)result.flowPlans=plans;
 }
 if(d.assignmentPlan)result.assignmentPlan={...d.assignmentPlan,rows:savedAssignments({...profile,dispatch:{...d,flights:updated}},until)};
 if(environment?.persistAssignments&&!skipGates){
  const signature=assignmentSignature(profile);
  if(!result.assignmentPlan||result.assignmentPlan.signature!==signature||JSON.stringify(result.flowPlans)!==JSON.stringify(d.flowPlans)||until-result.assignmentPlan.at>=30*MIN){
   const projection=advanceDispatch(profile,result,until+24*60*MIN,environment,true);
   const rows=projection.flights.filter(f=>f.aircraftId!=null&&f.scheduled>until&&f.departure>until).map(f=>({routeId:f.routeId,number:f.number,scheduled:f.scheduled,departure:f.departure,arrival:f.arrival,aircraftId:f.aircraftId,origin:f.origin,destination:f.destination,reason:f.reason,...(f.gates?{gates:f.gates}:{}),...(f.scheduledArrival!=null?{scheduledArrival:f.scheduledArrival}:{})}));
   result.assignmentPlan={at:until,signature,rows};
  }
 }
 return result;
}
export function flightStatus(f,now){return f.aircraftId===null?(taxiWait(f)?(now<f.scheduled+DELAY?"Waiting for taxi":"Cancelled"):aircraftWait(f)?(now<f.scheduled+DELAY?"Waiting for aircraft":"Cancelled"):"Unassigned"):now<f.departure?(f.departure>f.scheduled?"Delayed":"Scheduled"):now<f.arrival?"En route":f.groundArrival?.blocked?"Ground issue":"Arrived";}
const rad=Math.PI/180,deg=180/Math.PI;
const vec=a=>[Math.cos(a.lat*rad)*Math.cos(a.lng*rad),Math.cos(a.lat*rad)*Math.sin(a.lng*rad),Math.sin(a.lat*rad)];
export function positionOnFlight(f,now){
 if(f.groundDeparture&&now<f.departure+f.groundDeparture.durationMs)return groundDeparturePosition(f,now);
 if(f.groundArrival&&!f.groundArrival.blocked&&now>=f.arrival-f.groundArrival.durationMs)return groundArrivalPosition(f,now);
 if(f.motionProfile){const p=performancePosition(f,now);if(p)return {...p,motionSource:"performance"};}
 if(f.runwayPlan)return {...flightTelemetry(f,now,plannedPosition(f,now)),motionSource:"legacy"};
 const t=Math.max(0,Math.min(1,(now-f.departure)/(f.arrival-f.departure||1))),a=vec(f.origin),b=vec(f.destination),angle=Math.acos(Math.max(-1,Math.min(1,a.reduce((s,n,i)=>s+n*b[i],0)))),sin=Math.sin(angle);
 const point=u=>{if(Math.abs(sin)<1e-8)return {lat:f.origin.lat+(f.destination.lat-f.origin.lat)*u,lng:((f.origin.lng+(((f.destination.lng-f.origin.lng+540)%360)-180)*u+540)%360)-180};const v=a.map((n,i)=>(n*Math.sin((1-u)*angle)+b[i]*Math.sin(u*angle))/sin);return {lat:Math.atan2(v[2],Math.hypot(v[0],v[1]))*deg,lng:Math.atan2(v[1],v[0])*deg};};
 const p=point(t),q=point(Math.min(1,t+.0001)),prev=t>=.9999?point(Math.max(0,t-.0001)):p,end=t>=.9999?p:q,dl=(end.lng-prev.lng)*rad,l1=prev.lat*rad,l2=end.lat*rad;
 const heading=(Math.atan2(Math.sin(dl)*Math.cos(l2),Math.cos(l1)*Math.sin(l2)-Math.sin(l1)*Math.cos(l2)*Math.cos(dl))*deg+360)%360;
 return {...flightTelemetry(f,now,{...p,heading,phase:"En route",groundSpeedKt:distanceNm(f.origin,f.destination)*3600000/Math.max(1,f.arrival-f.departure)}),motionSource:"legacy"};
}
export function dispatchView(profile,now,computed=null,prepared=[],flightPrefix=profile.airlineIcao){
 const d=profile.dispatch;if(!d)return {active:false,tails:[],flights:[],markers:[],catchingUp:false,rewound:false};
 const rewound=now<d.cursor;const live=rewound?d:computed||advanceDispatch(profile,d,now),presentation=dispatchPresentation(live.cursor,now),catchingUp=presentation.catchingUp,at=presentation.at,byId=new Map((profile.fleet||[]).map(a=>[a.id,a]));
 const gateState=reconcileOnBlock(live.gateState,live.tails,at);
 const nextByTail=new Map();
 for(const f of [...live.flights,...prepared].filter(f=>f.aircraftId!=null&&f.departure>at&&f.departure<=at+DEPARTURE_PREPARATION_MS).sort((a,b)=>a.departure-b.departure||a.routeId-b.routeId))if(!nextByTail.has(f.aircraftId))nextByTail.set(f.aircraftId,f);
 const committed=new Set(live.flights.filter(f=>f.aircraftId!=null).map(flightKey));
 const tails=live.tails.map(t=>{const f=t.last,aircraft=byId.get(t.id),status=aircraft&&aircraft.acquiredAt>at?"Not delivered":f&&at<f.departure?"Delayed":f&&at<f.arrival?"En route":f?.groundArrival?.blocked?"Ground issue":at<t.readyAt?"Turnaround":"Parked";const airport=status==="En route"?null:status==="Delayed"?f.origin:t.location,upcoming=nextByTail.get(t.id),preparation=airport&&status==="Parked"&&upcoming?.origin.id===airport.id&&t.readyAt<=upcoming.departure-DEPARTURE_PREPARATION_MS?departureCountdown(upcoming,at,flightPrefix,!committed.has(flightKey(upcoming))):null;return {...t,aircraft,status,preparation,serviceLabel:status==="Turnaround"?(t.service?.mode==="arrival"?"Arrival service":"Turnaround"):preparation?"Departure prep":status,stand:gateState?.occupied.find(o=>o.aircraftId===t.id)?.stand||null,airport};});
 const markers=tails.flatMap(t=>{
 if(!t.aircraft||t.status==="Not delivered")return [];
 const common={id:t.id,registration:t.aircraft.registration,icao:getAircraft(t.aircraft.modelId)?.icao,wingtip:t.aircraft.options?.wingtip};
 if(t.status==="En route")return [{...common,...positionOnFlight(t.last,at),motionFlight:t.last,number:profile.airlineIcao+t.last.number,route:(t.last.origin.iata||t.last.origin.ident)+"–"+(t.last.destination.iata||t.last.destination.ident)}];
 if(t.status==="Ground issue")return [{...common,...positionOnFlight(t.last,t.last.arrival),phase:"Ground issue",airborne:false,groundSpeedKt:0,number:t.aircraft.registration,route:t.last.destination.iata||t.last.destination.ident}];
 if(!t.stand?.position||!t.airport)return [];
 const alt=t.airport.elevationFt;
 return [{...common,...t.stand.position,heading:t.stand.heading,number:t.aircraft.registration,route:t.airport.iata||t.airport.ident,phase:t.status==="Turnaround"?t.serviceLabel:"Parked",turnaround:turnaroundCountdown(t,at),preparation:t.preparation,standLabel:t.stand.label,parked:true,groundSpeedKt:0,altitudeFt:Number.isFinite(alt)?alt:0,altitudeReference:Number.isFinite(alt)?"MSL":"REL",altitudeEstimated:true,airborne:false,motionSource:"ground"}];
 });
 return {active:true,tails,flights:live.flights,markers,catchingUp,rewound,at,gateState,flowPlans:live.flowPlans||[]};
}
// Near-term preparation is a read-only forecast; actual dispatch rechecks all constraints.
export function dispatchPreparationForecast(profile,checkpoint,now,environment=null){
 if(!checkpoint||now<profile.dispatch?.cursor||checkpoint.cursor<Math.floor(now/MIN)*MIN)return [];
 const end=now+DEPARTURE_PREPARATION_MS;
 if(!departuresBetween(profile.routes,checkpoint.cursor,end+EARLY_DEPARTURE_MS).length&&!checkpoint.flights.some(f=>(aircraftWait(f)||taxiWait(f))&&f.scheduled+DELAY>checkpoint.cursor))return [];
 const projection=advanceDispatch(profile,checkpoint,end,environment,true);
 return projection.flights.filter(f=>f.aircraftId!=null&&f.departure>now&&f.departure<=end);
}
// Forecast is read-only and never reserves aircraft or modifies the saved checkpoint.
export function dispatchForecast(profile,checkpoint,now,hours=24,environment=null){
 if(!checkpoint||now<profile.dispatch.cursor||checkpoint.cursor<Math.floor(now/MIN)*MIN)return [];
 const end=advanceDispatch(profile,checkpoint,now+Math.max(1,Math.min(26,hours))*60*MIN,environment,true);
 const unresolved=new Set(checkpoint.flights.filter(f=>aircraftWait(f)||taxiWait(f)).map(flightKey));
 return end.flights.filter(x=>x.scheduled>now&&(x.aircraftId===null||x.departure>now)||x.aircraftId!==null&&x.departure>now&&unresolved.has(flightKey(x)));
}
export function canStartDispatch(profile){return !!profile?.fleet?.length;}
export function needsDispatchSync(profile,now){const d=profile?.dispatch;return d?now>=d.cursor+MIN||profile.fleet.some(a=>!d.tails.some(t=>t.id===a.id)):canStartDispatch(profile); }
export function metersPerPixel(lat,zoom,tileSize=512){return 40075016.686*Math.max(.01,Math.cos(lat*rad))/(tileSize*2**zoom);}
