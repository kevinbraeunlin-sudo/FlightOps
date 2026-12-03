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
  seen.add(x.flightId);return {flightId:x.flightId,originAirportId:x.originAirportId,destinationAirportId:x.destinationAirportId,modelId:x.modelId,source:x.source,outAt:x.outAt,inAt:x.inAt};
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
