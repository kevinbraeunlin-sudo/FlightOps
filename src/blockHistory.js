import {getAircraft} from "./aircraft.js";
// Only completed gate-to-gate observations; never feed estimates back as measurements.
// Bounded local history, separated by direction, aircraft variant and source.
export const MAX_BLOCK_OBSERVATIONS=5000;
export function validateBlockHistory(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>MAX_BLOCK_OBSERVATIONS)throw Error("Invalid block time history");
 const seen=new Set();
 return value.map(x=>{
  if(!x||typeof x.flightId!=="string"||!x.flightId||x.flightId.length>128||seen.has(x.flightId)||!Number.isSafeInteger(x.originAirportId)||x.originAirportId<=0||!Number.isSafeInteger(x.destinationAirportId)||x.destinationAirportId<=0||x.originAirportId===x.destinationAirportId||!getAircraft(x.modelId)?.marketEligible||!["simulation","observed"].includes(x.source)||!Number.isSafeInteger(x.outAt)||!Number.isSafeInteger(x.inAt)||x.outAt<Date.UTC(2000,0,1)||x.inAt>Date.UTC(2100,0,1)||x.inAt-x.outAt<10*60000||x.inAt-x.outAt>1800*60000)throw Error("Invalid completed flight observation");
  const extra=validateFlightPhases(x);
  seen.add(x.flightId);return {flightId:x.flightId,originAirportId:x.originAirportId,destinationAirportId:x.destinationAirportId,modelId:x.modelId,source:x.source,outAt:x.outAt,inAt:x.inAt,...extra};
 });
}
export function recordCompletedBlock(profile,flight){
 if(flight?.status!=="completed"||flight.diverted||flight.cancelled)throw Error("Only completed flights on the planned route can teach block time");
 const history=validateBlockHistory(profile.blockHistory),sample=validateBlockHistory([flight])[0];
 if(history.some(x=>x.flightId===sample.flightId))return profile;
 return {...profile,blockHistory:[...history,sample].slice(-MAX_BLOCK_OBSERVATIONS)};
}
export function learnedBlockMinutes(history,originAirportId,destinationAirportId,modelId){
 const matches=(history||[]).filter(x=>x.originAirportId===originAirportId&&x.destinationAirportId===destinationAirportId&&x.modelId===modelId);
 // Real observations take precedence when sufficiently numerous; do not mix sources.
 const observed=matches.filter(x=>x.source==="observed"),sim=matches.filter(x=>x.source==="simulation");
 const selected=observed.length>=3?observed:sim.length>=3?sim:[];
 if(selected.length<3)return null;
 const recent=[...selected].sort((a,b)=>a.inAt-b.inAt).slice(-20),samples=recent.map(x=>(x.inAt-x.outAt)/60000).sort((a,b)=>a-b);
 const median=(samples[Math.floor((samples.length-1)/2)]+samples[Math.floor(samples.length/2)])/2;
 return {minutes:Math.ceil(median/5)*5,samples:samples.length,source:recent[0].source};
}

const MIN=60000;
const validTimestamp=v=>Number.isSafeInteger(v)&&v>=Date.UTC(2000,0,1)&&v<=Date.UTC(2100,0,1);
function validateFlightPhases(x){
 const result={};
 for(const k of ["offAt","onAt","scheduledOutAt","scheduledInAt","previousInAt","groundReadyAt","boardingStartAt","boardingEndAt"]){const v=x[k];if(v==null)continue;if(!validTimestamp(v))throw Error("Invalid flight phase timestamp");result[k]=v;}
 const {offAt, onAt, previousInAt, groundReadyAt, boardingStartAt,boardingEndAt}=result;
 if(offAt!=null&&(offAt<x.outAt||offAt>x.inAt)||onAt!=null&&(onAt<x.outAt||onAt>x.inAt)||offAt!=null&&onAt!=null&&onAt<offAt)throw Error("Invalid OUT/OFF/ON/IN chronology");
 if(previousInAt!=null&&previousInAt>x.outAt||groundReadyAt!=null&&(previousInAt==null||groundReadyAt<previousInAt||groundReadyAt>x.outAt))throw Error("Invalid turnaround chronology");
 if(boardingStartAt!=null&&(boardingStartAt>x.outAt||previousInAt!=null&&boardingStartAt<previousInAt)||boardingEndAt!=null&&(boardingStartAt==null||boardingEndAt<boardingStartAt||boardingEndAt>x.outAt||groundReadyAt!=null&&boardingEndAt>groundReadyAt))throw Error("Invalid boarding chronology");
 if(x.delayCauses!=null){if(!Array.isArray(x.delayCauses)||x.delayCauses.length>12||x.delayCauses.some(d=>typeof d!=="string"||!d.trim()||d.length>80))throw Error("Invalid delay causes");result.delayCauses=[...new Set(x.delayCauses)];}
 return result;
}
export function flightPhaseMinutes(x){
 const delta=(a,b)=>a==null||b==null?null:(b-a)/MIN;
 return {taxiOut:delta(x.outAt,x.offAt),airborne:delta(x.offAt,x.onAt),taxiIn:delta(x.onAt,x.inAt),block:delta(x.outAt,x.inAt),groundTime:delta(x.previousInAt,x.outAt),serviceTime:delta(x.previousInAt,x.groundReadyAt),boarding:delta(x.boardingStartAt,x.boardingEndAt),departureDeviation:delta(x.scheduledOutAt,x.outAt),arrivalDeviation:delta(x.scheduledInAt,x.inAt)};
}
function summarize(matches,metric,round=1){
 const valid=matches.map(x=>({x,n:flightPhaseMinutes(x)[metric]})).filter(v=>v.n!==null&&Number.isFinite(v.n));
 const observed=valid.filter(v=>v.x.source==="observed"),sim=valid.filter(v=>v.x.source==="simulation");
 const selected=observed.length>=3?observed:sim.length>=3?sim:[];
 if(selected.length<3)return null;
 const recent=[...selected].sort((a,b)=>a.x.inAt-b.x.inAt).slice(-20),nums=recent.map(v=>v.n).sort((a,b)=>a-b);
 const median=(nums[Math.floor((nums.length-1)/2)]+nums[Math.floor(nums.length/2)])/2;
 return {minutes:Math.ceil(median/round)*round,samples:nums.length,source:recent[0].x.source};
}
export function learnedFlightPhases(history,origin,destination,modelId){
 const all=(history||[]).filter(x=>x.modelId===modelId),route=all.filter(x=>x.originAirportId===origin&&x.destinationAirportId===destination);
 return {taxiOut:summarize(all.filter(x=>x.originAirportId===origin),"taxiOut"),airborne:summarize(route,"airborne"),taxiIn:summarize(all.filter(x=>x.destinationAirportId===destination),"taxiIn"),departureDeviation:summarize(route,"departureDeviation"),arrivalDeviation:summarize(route,"arrivalDeviation")};
}
export function learnedTurnaroundMinutes(history,airportId,modelId){
 // Learn readiness, not idle parking, schedule buffer or ATC hold.
 // The future completion collector must confirm previous IN is the same aircraft.
 const rows=(history||[]).filter(x=>(airportId==null||x.originAirportId===airportId)&&x.modelId===modelId&&x.previousInAt!=null&&x.groundReadyAt!=null&&(x.groundReadyAt-x.previousInAt)>=15*MIN&&(x.groundReadyAt-x.previousInAt)<=240*MIN);
 return summarize(rows,"serviceTime",5);
}

export function learnedGroundService(history,modelId){const rows=(history||[]).filter(x=>x.modelId===modelId);return {turnaround:learnedTurnaroundMinutes(rows,null,modelId),boarding:summarize(rows.filter(x=>x.boardingStartAt!=null&&x.boardingEndAt!=null&&x.boardingEndAt>x.boardingStartAt&&x.boardingEndAt-x.boardingStartAt<=180*MIN),"boarding",5)};}
