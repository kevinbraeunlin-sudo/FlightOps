import {expireBlockedDepartureDuties} from "./blockedDepartureExpiry.js";
import {measurePerformance} from "./performanceDiagnostics.js";
import {towAvailable,towReservations,activeGroundTows} from "./poeGroundTow.js";
import {preparePublishedFares,reconcileEconomy,restoreEconomy,operatingNet} from "./flightEconomy.js";
import {reconcilePassengerBookings,restorePassengerBookings,BOOKING_VERSION,bookingTotals} from "./passengerBookings.js";
import {attachPassengerDemand,validateFlightDemand,DEMAND_VERSION,aircraftSeatCapacity} from "./passengerDemand.js";
import {repairFutureUnassigned} from "./rollingAirlineTrial.js";
import {DAY} from "./dispatchConstants.js";
export const POE_PLANNING_LEAD=2*DAY;
// Opt-in authoritative POE operations. The rolling runtime is reused, but
// there is no second dispatcher for this airline once operations start.
import {startSavedAirlineTrial,advanceSavedAirlineTrial,restoreSavedAirlineTrial,ensureTrialPlanningLead} from "./savedAirlineTrial.js";
import {liveLabMarkers} from "./progressiveLiveLab.js";
import {getAircraft} from "./aircraft.js";
import {flightKey} from "./dispatchConstants.js";
export function canSelectPoe(profile){
 const d=profile?.dispatch;
 return !!profile&&!Object.keys(d?.groundTows??{}).length&&!d?.flights?.length&&!d?.tails?.some(t=>t.last||t.service||profile.fleet.find(a=>a.id===t.id)?.location.id!==t.location.id)&&!d?.gateState?.reservations?.length&&!d?.assignmentPlan?.rows?.length;
}
export function startPoeOperations(profile,environment,at){
 if(!canSelectPoe(profile))throw Error("Existing flight operations require a verified migration");
 let runtime=startSavedAirlineTrial(profile,environment,at,{initialOccupied:profile.dispatch?.gateState?.occupied??[]});
 // Commit the overnight return before bookings are first published. Extend
 // through the existing rolling planner; no extra physical simulation.
 runtime=ensureTrialPlanningLead(runtime,POE_PLANNING_LEAD);
 if(runtime.lifecycle.tails.some(t=>!runtime.lifecycle.initialStands[t.id]?.position))throw Error("Every aircraft needs a verified compatible parking position before starting POE");
 return {...reconcileEconomy(reconcilePassengerBookings(preparePublishedFares(attachPassengerDemand(runtime)))),rotationPlanningVersion:2};
}
// Re-use the existing rotation planner, keeping dated market demand and
// published fares. Capacity follows the reassigned tail, even for locked days.
export function recoverExpiredDepartures(runtime){
 const lifecycle=expireBlockedDepartureDuties(runtime.lifecycle,runtime.scenario.profile);
 if(lifecycle===runtime.lifecycle)return runtime;
 const next=repairFutureUnassigned({...runtime,lifecycle});
 const fleet=new Map(runtime.scenario.profile.fleet.map(a=>[a.id,a])),records={...next.lifecycle.records};
 for(const [key,r] of Object.entries(records)){
  if(r.aircraftId===runtime.lifecycle.records[key]?.aircraftId)continue;
  const d=r.demand;if(!d)throw Error("Missing dated demand during departure recovery");
  const seatsByClass=aircraftSeatCapacity(fleet.get(r.aircraftId)),seats=Object.values(seatsByClass).reduce((a,b)=>a+b,0);
  records[key]={...r,demand:{...d,seatsByClass,seats,potentialServed:Math.min(d.scenarioRequests,seats),potentialUnserved:Math.max(0,d.scenarioRequests-seats)}};
 }
 return {...next,lifecycle:{...next.lifecycle,records}};
}
export function advancePoeOperations(runtime,environment,at){
 if(runtime.demandVersion!==DEMAND_VERSION)runtime=attachPassengerDemand(runtime);
 if(runtime.bookingVersion!==BOOKING_VERSION)runtime=reconcilePassengerBookings(runtime,null,{migrate:true});
 if(runtime.economyVersion==null)runtime=reconcileEconomy(runtime);
 // Existing saves keep their actual and assigned history. Reconsider only
 // future unassigned flights once on the new planner; preserve market pools
 // and published prices, update newly available seats before advancing time.
 if(runtime.rotationPlanningVersion!==2){
  const before=runtime,repaired=repairFutureUnassigned(runtime);
  if(repaired!==runtime){
   const fleet=new Map(runtime.scenario.profile.fleet.map(a=>[a.id,a])),records={...repaired.lifecycle.records};
   for(const [key,r] of Object.entries(records)){
    if(r.aircraftId==null||before.lifecycle.records[key]?.aircraftId!=null)continue;
    const d=r.demand,seatsByClass=aircraftSeatCapacity(fleet.get(r.aircraftId)),seats=Object.values(seatsByClass).reduce((a,b)=>a+b,0);
    records[key]={...r,demand:{...d,seatsByClass,seats,potentialServed:Math.min(d.scenarioRequests,seats),potentialUnserved:Math.max(0,d.scenarioRequests-seats)}};
   }
   runtime=reconcilePassengerBookings({...repaired,lifecycle:{...repaired.lifecycle,records}},before);
  }
  runtime={...runtime,rotationPlanningVersion:2};
 }
 // Also recover an old saved blockage before the first new movement slice.
 if(at>runtime.lifecycle.cursor){
  const recovered=recoverExpiredDepartures(runtime);
  if(recovered!==runtime)runtime=reconcilePassengerBookings(preparePublishedFares(recovered,runtime),runtime,{edited:true});
 }
 const next=advanceSavedAirlineTrial(runtime,environment,at,{planningLeadMs:POE_PLANNING_LEAD});
 const demand=measurePerformance("poe-demand",()=>next.scenario.to!==runtime.scenario.to?attachPassengerDemand(next,runtime):next);
 const recovered=next.lifecycle.cursor>runtime.lifecycle.cursor?recoverExpiredDepartures(demand):demand;
 const fares=measurePerformance("poe-fares",()=>preparePublishedFares(recovered,runtime));
 const booked=measurePerformance("poe-bookings",()=>reconcilePassengerBookings(fares,runtime,{edited:recovered!==demand}));
 return measurePerformance("poe-economy",()=>reconcileEconomy(booked,runtime));
}
export function restorePoeOperations(raw,profile,validateProfile){
 const r=restoreSavedAirlineTrial(raw,validateProfile),p=r.scenario.profile;
 if(raw.rotationPlanningVersion!=null&&![1,2].includes(raw.rotationPlanningVersion))throw Error("Unsupported rotation planning version");
 if(raw.rotationPlanningVersion!=null)r.rotationPlanningVersion=raw.rotationPlanningVersion;
 if(!profile||profile.dispatch||p.airlineIcao!==profile.airlineIcao||p.createdAt!==profile.createdAt||["fleet","routes","groundProfiles","homebase","operationsMode"].some(k=>JSON.stringify(p[k])!==JSON.stringify(profile[k])))throw Error("POE operations and airline configuration disagree");
 if(raw.demandVersion!=null){if(raw.demandVersion!==DEMAND_VERSION)throw Error("Unsupported passenger demand version");for(const f of Object.values(r.lifecycle.records))validateFlightDemand(f.demand,f);const restored=restoreEconomy(raw,restorePassengerBookings(raw,{...r,demandVersion:DEMAND_VERSION}));if(operatingNet(restored)!==(profile.operatingNetUsd??0)||(restored.scenario.profile.operatingNetUsd??0)!==(profile.operatingNetUsd??0)||restored.scenario.profile.balance!==profile.balance)throw Error("Operating ledger does not match balance");return restored;}
 if(raw.bookingVersion!=null)throw Error("Booking snapshot requires passenger demand");
 return r;
}
export function poeOperationsView(runtime,now){
 if(!runtime)return {active:false,tails:[],flights:[],markers:[],gateState:{occupied:[],reservations:[]},rewound:false,catchingUp:false,at:now,poe:true};
 const {scenario,lifecycle:s}=runtime,p=scenario.profile,at=s.cursor;
 const airports=new Map(scenario.mappedAirports.map(a=>[a.id,a])),fleet=new Map(p.fleet.map(a=>[a.id,a])),routes=new Map(p.routes.map(r=>[r.id,r]));
 const liveTailById=new Map(s.tails.map(t=>[t.id,t]));
 const records=Object.values(s.records).map(r=>{
  const route=r.historicalRoute??routes.get(r.routeId),candidate=liveTailById.get(r.aircraftId),t=candidate?.flightKey===flightKey(r)?candidate:undefined,g=r.groundPreview;
  const prior=r.plannedPredecessorKey?s.records[r.plannedPredecessorKey]:null;
  const expectedDeparture=Math.max(r.scheduled,r.estimatedDeparture??r.scheduled,r.turnaround?.plannedReadyAt??r.scheduled);
  const phase=r.actual.IN!=null?"Arrived":r.status==="cancelled"?"Cancelled":r.aircraftId==null?"No aircraft":r.status==="blocked"||g?.stage==="Blocked"?"Ground issue":g?.tugService?.stage==="Coupling tug"||g?.tugService?.stage==="Disconnecting tug"?g.tugService.stage:r.actual.OUT!=null?t?.phase??"Active":t?.phase==="Parked"?"Planned":t?.phase??"Planned";
  return {...r,expectedDeparture,plannedInbound:prior?{number:prior.number,scheduled:prior.scheduled,arrival:prior.actual.IN??prior.estimatedArrival,arrived:prior.actual.IN!=null}:null,passengers:bookingTotals(r.booking),origin:route?.origin,destination:route?.destination,status:phase,phase,reason:r.activationWait??(g?.reason&&g.stage==="Blocked"&&g.stand?.label?g.reason+" · Stand "+g.stand.label+(g.departureSource?" · "+g.departureSource:""):g?.reason)??r.reason??null,registration:fleet.get(r.aircraftId)?.registration??null,modelId:fleet.get(r.aircraftId)?.modelId??null,departure:r.actual.OUT??null,arrival:r.actual.IN??null,scheduledArrival:r.estimatedArrival??null,gate:r.arrivalStand?.stand?.label??r.departureStand?.label??g?.stand?.label??(t&&r.actual.OUT==null?(s.parkedStands??s.initialStands)?.[t.id]?.label:null)??null};
 });
 const byKey=new Map(records.map(r=>[flightKey(r),r])),occupied=[],reservations=towReservations(s);
 const tails=s.tails.map(t=>{
  const a=fleet.get(t.id),r=byKey.get(t.flightKey),stand=(s.parkedStands??s.initialStands)?.[t.id]??null;
  if(stand&&t.airportId!=null)occupied.push({aircraftId:t.id,airportId:t.airportId,stand});
  if(r?.arrivalStand?.status==="Reserved")reservations.push({aircraftId:t.id,airportId:r.destinationId,stand:r.arrivalStand.stand,routeId:r.routeId,scheduled:r.scheduled});
  const tow=s.groundTows?.[t.id];
  return {...t,aircraft:a,airport:airports.get(t.airportId)??null,stand,towAvailable:towAvailable(s,t),tow: tow?{stage:tow.stage,from:tow.plan.source.label,to:tow.plan.target.label}:null,status:tow?.stage??(r?.groundPreview?.tugService?.stage||t.phase),serviceLabel:tow?.stage??(r?.groundPreview?.tugService?.stage||t.phase),last:r??null};
 });
 const viewTailById=new Map(tails.map(t=>[t.id,t]));
 const markers=liveLabMarkers(s,scenario).map(m=>{
  const a=fleet.get(m.id),t=viewTailById.get(m.id),r=t?.last,airport=t?.airport;
  const g=r?.groundPreview,approach=g?.approach,progress=g?.center?.waypointProgress??g?.departure?.waypointProgress,flightIntent=[];
  if(r&&m.airborne){
   if(approach?.runway){if(["Entry","Downwind","Base","Final","Complete"].includes(approach.stage)){const pts=approach.points;let at=m;for(const [phase,target] of [["Approach",approach.stage==="Entry"?pts?.start:null],["Downwind",["Entry","Downwind"].includes(approach.stage)?pts?.base:null],["Base",["Entry","Downwind","Base"].includes(approach.stage)?pts?.intercept:null],["Final",approach.runway.threshold]])if(target){flightIntent.push({phase,points:[at,target]});at=target;}}}
   else if(r.destination){const controller=g?.center??g?.departure;const target=controller?.destination??r.destination;flightIntent.push({phase:g?.center?.stage==="Descent"?"Descent":"En route",points:[m,...(progress?.legs??[]).slice(progress?.nextIndex??0).map(l=>l.point),target]});}
  }
  const tow=s.groundTows?.[m.id],assignedTug=tow?.tugId?s.groundTugs?.[tow.tugId]:null;
  return {...m,...(m.airborne&&t?.flightKey&&r?.actual?.OFF!=null?{airMotion:{key:t.flightKey,at:s.cursor}}:{}),groundTowActive:!!t?.tow,assignedTug:assignedTug?{id:assignedTug.id,vehicleId:assignedTug.vehicleId}:null,flightIntent,registration:a?.registration,icao:getAircraft(a?.modelId)?.icao,wingtip:a?.options?.wingtip,number:r?scenario.profile.airlineIcao+r.number:a?.registration,route:t?.tow?"Tow "+t.tow.from+" → "+t.tow.to:r?(r.origin.iata||r.origin.ident)+"–"+(r.destination.iata||r.destination.ident):airport?.iata||airport?.ident,altitudeFt:m.altitudeFt??airport?.elevationFt??0,altitudeReference:m.altitudeReference??"MSL",aglFt:m.aglFt??(m.airborne?undefined:0)};
 });
 return {active:true,poe:true,at,rewound:now<at,catchingUp:now-at>=60000,tails,flights:records,markers,gateState:{occupied,reservations},groundMovements:activeGroundTows(s).map(j=>({aircraftId:j.aircraftId,airportId:j.airportId,stage:j.stage,from:j.plan.source.label,to:j.plan.target.label,requestedAt:j.requestedAt})),plannedUntil:scenario.to,startedAt:scenario.from,operatingNetUsd:operatingNet(runtime),cancelledBookings:Object.values(runtime.bookingCancellations??{}).reduce((n,c)=>n+Object.values(c.classes).reduce((a,b)=>a+b,0),0)};
}

// The heavy projection is tied to an immutable committed runtime, not the
// display clock. Callers may reuse its arrays until the next checkpoint.
export function poeViewAt(snapshot,now){
 if(!snapshot?.active)return snapshot;
 const rewound=now<snapshot.at,catchingUp=now-snapshot.at>=60000;
 return rewound===snapshot.rewound&&catchingUp===snapshot.catchingUp?snapshot:{...snapshot,rewound,catchingUp};
}
