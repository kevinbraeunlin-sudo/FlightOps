// Directional fare-only changes. No timetable, tail or airport edits.
import {FARE_CLASSES,suggestedFares,validateFares} from "./ticketFares.js";
import {distanceNm} from "./schedule.js";
import {preparePublishedFares,reconcileEconomy} from "./flightEconomy.js";
import {reconcilePassengerBookings} from "./passengerBookings.js";
export const directionSchedules=(routes,from,to)=>(routes||[]).filter(r=>r.enabled&&r.origin.id===from&&r.destination.id===to);
export function farePatch(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||!Object.keys(raw).length||!Object.entries(raw).every(([k,v])=>FARE_CLASSES.includes(k)&&Number.isSafeInteger(v)&&v>=1&&v<=50000))throw Error("Invalid cabin fare changes");
 return {...raw};
}
export function fareBaseline(legs,reference){
 const values=legs.map(r=>r.fares??reference);
 return {base:Object.fromEntries(FARE_CLASSES.map(k=>[k,values.length&&values.every(v=>v[k]===values[0][k])?values[0][k]:reference[k]])),mixed:FARE_CLASSES.filter(k=>values.some(v=>v[k]!==values[0][k]))};
}
export function setDirectionFares(profile,action){
 const {originId,destinationId,routeIds,confirmed}=action;
 if(confirmed!==true||!Number.isSafeInteger(originId)||!Number.isSafeInteger(destinationId)||originId===destinationId)throw Error("Confirm a valid directional fare edit");
 const changes=farePatch(action.fares),direction=directionSchedules(profile.routes,originId,destinationId);
 if(action.scope!=null&&action.scope!=="schedule")throw Error("Invalid fare edit scope");
 const legs=action.scope==="schedule"?direction.filter(r=>r.id===action.scheduleId):direction;
 if(!legs.length||!Array.isArray(routeIds)||routeIds.length!==legs.length||new Set(routeIds).size!==legs.length||!legs.every(r=>routeIds.includes(r.id)))throw Error("Schedules changed; reopen the price editor");
 const ids=new Set(routeIds);
 return {...profile,routes:profile.routes.map(r=>ids.has(r.id)?{...r,fares:validateFares({...r.fares??suggestedFares(distanceNm(r.origin,r.destination)),...changes})}:r)};
}
export function applyPoeFareEdit(runtime,profile){
 // Reuse dated fare-lock logic. Do not rebuild assignments, demand pools,
 // ground tasks or history for a pure price change.
 const next={...runtime,scenario:{...runtime.scenario,profile}};
 return reconcileEconomy(reconcilePassengerBookings(preparePublishedFares(next,runtime),runtime,{edited:true}),runtime);
}
