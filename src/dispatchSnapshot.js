// Legacy snapshot codec. Kept separate from operational decisions during POE migration.
import {MIN,HISTORY,DELAY} from "./dispatchConstants.js";
import {validateLegacyTows} from "./legacyGroundTow.js";
import {EARLY_DEPARTURE_MS} from "./departurePunctuality.js";
import {validateHomebase} from "./homebase.js";
import {validateFlowPlans} from "./runwayFlowPlan.js";
import {validateTaxiOutObservation} from "./taxiOutTiming.js";
import {validateGroundArrival} from "./groundArrival.js";
import {validateGroundDeparture} from "./groundMovement.js";
import {validateGateState,validateFlightGates} from "./gatePlanning.js";
import {validateMotionProfile} from "./flightPerformance.js";
import {validateRunwayPlan} from "./runwayPlanning.js";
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
 const groundTows=validateLegacyTows(d.groundTows,result,fleet);if(groundTows&&Object.keys(groundTows).length)result.groundTows=groundTows;
 if(d.assignmentPlan!=null){
  const plan=d.assignmentPlan;
  if(!time(plan.at)||plan.at>d.cursor||typeof plan.signature!=="string"||plan.signature.length>500000||!Array.isArray(plan.rows)||plan.rows.length>HISTORY)throw Error("Invalid assignment plan");
  const rows=plan.rows.map(x=>validateFlight(x,ids));
  if(rows.some(f=>f.aircraftId===null||f.taxiOutObservation||f.scheduled<=d.cursor||f.departure<=d.cursor||f.scheduled>plan.at+26*60*MIN)||new Set(rows.map(f=>f.routeId+":"+f.scheduled)).size!==rows.length)throw Error("Invalid future assignment");
  result.assignmentPlan={at:plan.at,signature:plan.signature,rows};
 }
 return result;
}
