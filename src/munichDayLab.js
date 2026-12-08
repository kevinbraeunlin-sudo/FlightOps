import {holdEntries} from "./groundHolds.js";
// Isolated fictional Munich test schedule, not current airline timetables.
import {advanceDispatch,startDispatch,dispatchView,flightStatus} from "./dispatcher.js";
import {groundOccupancy} from "./groundOccupancy.js";
import {getAircraft} from "./aircraft.js";
import {observeFootprints} from "./footprintObservation.js";
import {DAY_START,DAY_END,MIN,labWind,createAirportLabEnvironment} from "./airportLabScenario.js";
export {DAY_START,DAY_END,MIN,labWind,createAirportDay,createMunichDay} from "./airportLabScenario.js";
// Legacy baseline for regression scripts only; never drives the POE test map.
export function createMunichEnvironment(scenario,runways,ground,footprintReservations=false){
 const {id,icao}=scenario.profile.homebase;
 return {...createAirportLabEnvironment(scenario,runways,ground),speedBasedDefault:true,requireMappedArrival:false,persistAssignments:false,followingTraffic:!footprintReservations,taxiDynamicsVersion:1,dynamicTaxiRouting:!footprintReservations,runwayOccupancy:true,runwayHolding:true,junctionReservations:!footprintReservations,footprintReservations,corridorReservations:!footprintReservations,stableRunwayFlow:true,munichLab:{airportId:id,airportCode:icao,assignments:scenario.assignments}};
}
export function labView(scenario,dispatch,at){
 const v=dispatchView({...scenario.profile,dispatch},at,dispatch),routes=new Map(scenario.profile.routes.map(r=>[r.id,r]));
 const modelIds=new Map(scenario.profile.fleet.map(a=>[a.id,a.modelId]));
 const markers=v.markers.map(m=>({...m,modelId:modelIds.get(m.id),carrier:scenario.carriers[m.id],number:m.motionFlight?scenario.carriers[m.id]+(routes.get(m.motionFlight.routeId)?.flightNumber||m.motionFlight.number):m.number}));
 return {...v,markers};
}
export function labReport(scenario,dispatch,at,environment){
 const v=labView(scenario,dispatch,at),id=scenario.profile.homebase.id,traffic=groundOccupancy(v.markers,environment.ground,v.at);
 const footprint=observeFootprints(v.markers,scenario.profile.homebase);
 const scheduled=scenario.profile.routes.filter(r=>DAY_START+Number(r.departure.slice(0,2))*60*MIN+Number(r.departure.slice(3))*MIN<=at).length;
 const flights=dispatch.flights,assigned=flights.filter(f=>f.aircraftId!=null),issues=flights.filter(f=>f.aircraftId==null||f.groundArrival?.blocked||f.origin.id===id&&!f.groundDeparture||f.destination.id===id&&!f.groundArrival);
 return {scheduled,assigned:assigned.length,arrived:assigned.filter(f=>f.arrival<=at).length,waiting:issues.filter(f=>f.aircraftId==null&&flightStatus(f,at)!=="Cancelled").length,cancelled:issues.filter(f=>flightStatus(f,at)==="Cancelled").length,mappedOut:assigned.filter(f=>f.origin.id===id&&f.groundDeparture).length,mappedIn:assigned.filter(f=>f.destination.id===id&&f.groundArrival&&!f.groundArrival.blocked).length,groundMoving:traffic.aircraft.length,conflicts:traffic.conflicts.length,footprintMovingPairs:footprint.movingPairs,footprintParkedPairs:footprint.parkedPairs,footprintUnknown:footprint.unknown,unlocated:traffic.unlocated,issues:issues.map(f=>({routeId:f.routeId,reason:f.reason||"Missing mapped "+scenario.profile.homebase.icao+" motion",status:flightStatus(f,at)}))};
}
export function initMunichDay(scenario,environment,change=true){
 const p=scenario.profile,env={...environment,wall:DAY_START,winds:{[p.homebase.id]:labWind(DAY_START,change,p.homebase.icao)}};
 return advanceDispatch(p,startDispatch(p,DAY_START),DAY_START,env);
}
export function advanceMunichDay(scenario,dispatch,target,environment,change=true,onCheckpoint=()=>{}){
 const p=scenario.profile,end=Math.min(DAY_END,Math.floor(target/MIN)*MIN);let d=dispatch;
 for(let t=d.cursor+MIN;t<=end;t+=MIN){
  const env={...environment,wall:t,winds:{[p.homebase.id]:labWind(t,change,p.homebase.icao)}};
  d=advanceDispatch(p,d,t,env);onCheckpoint(d,t);
 }
 return d;
}

 // Distinct flights touched by traffic planning, not a count of avoided collisions.
 // Keep observations across checkpoints even if a waiting flight subsequently starts.
 export function createTrafficEvidence(){return new Map();}
 export function collectTrafficEvidence(evidence,flights,at){
  for(const f of flights){
   const key=f.routeId+":"+f.scheduled,reason=String(f.reason||""),categories=[];
   if(f.aircraftId==null){
    if(/following traffic|opposing or unknown-direction traffic|runway reserved|taxi junction reserved|aircraft protection conflict/i.test(reason))categories.push("trafficWait");
    if(/flow transition/i.test(reason))categories.push("flowWait");
    if(/no available mapped route/i.test(reason))categories.push("routeUnavailable");
   }else{
    if(f.groundDeparture?.trafficControl)categories.push("speedRegulated");
    if(f.groundDeparture?.runwayHold){const holds=holdEntries(f.groundDeparture.runwayHold);if(holds.some(h=>h.kind==="junction"))categories.push("junctionHold");if(holds.some(h=>h.kind==="runway"))categories.push("holdShort");if(holds.length>1)categories.push("multipleHolds");}
    if([f.groundDeparture,f.groundArrival].some(g=>g?.taxiRoute?.status==="traffic-alternative"))categories.push("alternativeRoute");
   }
   if(!categories.length)continue;
   let row=evidence.get(key);
   if(!row){row={routeId:f.routeId,scheduled:f.scheduled,firstAt:at,lastAt:at,categories:[],reasons:[]};evidence.set(key,row);}
   row.lastAt=at;
   for(const category of categories)if(!row.categories.includes(category))row.categories.push(category);
   if(f.aircraftId==null&&reason&&!row.reasons.includes(reason))row.reasons.push(reason);
  }
  return evidence;
 }
 export function trafficEvidenceReport(evidence){
  const events=[...evidence.values()].map(r=>({...r,categories:[...r.categories],reasons:[...r.reasons]}));
  const count=category=>events.filter(r=>r.categories.includes(category)).length;
  return {affectedFlights:events.length,trafficWait:count("trafficWait"),flowWait:count("flowWait"),routeUnavailable:count("routeUnavailable"),speedRegulated:count("speedRegulated"),holdShort:count("holdShort"),junctionHold:count("junctionHold"),multipleHolds:count("multipleHolds"),alternativeRoute:count("alternativeRoute"),events};
 }
