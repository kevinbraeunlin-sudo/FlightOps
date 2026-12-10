// Cash recognition at actual IN only: reservations are unpaid until
// completion, so canceled reservations release commitments, not cash refunds.
import {suggestedFares,validateFares,FARE_CLASSES} from "./ticketFares.js";
import {distanceNm} from "./schedule.js";
import {getAircraft} from "./aircraft.js";
export const ECONOMY_VERSION=1;
const sum=(a)=>Object.values(a).reduce((n,x)=>n+x,0);
const valid=n=>Number.isSafeInteger(n);
export function flightSettlement(r,model,origin,destination){
 if(r.actual.IN==null||!r.booking?.transported||!r.fares)return null;
 const hours=(r.actual.IN-r.actual.OUT)/3600000,airHours=(r.actual.ON-r.actual.OFF)/3600000,nm=distanceNm(origin,destination);
 if(!model||!Number.isFinite(hours)||hours<0||!Number.isFinite(airHours)||airHours<0)throw Error("Invalid flight cost inputs");
 // Aircraft size and actual elapsed time are proxies, not measured fuel burn.
 const scale=Math.max(.35,(model.mtowKg??75000)/79000),pax=sum(r.booking.transported);
 const fuelKg=Math.round(350*scale+airHours*2350*Math.pow(scale,.85)+Math.max(0,hours-airHours)*500*scale);
 const revenue=FARE_CLASSES.reduce((n,k)=>n+r.fares[k]*r.booking.transported[k],0);
 const costs={fuel:Math.round(fuelKg*.85),airport:Math.round(500+750*scale+nm*.18*scale),handling:Math.round(400+350*scale+5*pax),operations:Math.round(hours*2100*Math.pow(scale,.7))};
 return {version:ECONOMY_VERSION,at:r.actual.IN,revenue,costs,fuelKg,net:revenue-sum(costs)};
}
export function reconcileEconomy(runtime,previous=null){
 const {scenario,lifecycle}=runtime,p=scenario.profile,old=previous?.lifecycle?.records??{},records={...lifecycle.records};
 const routes=new Map(p.routes.map(r=>[r.id,r])),airports=new Map(scenario.mappedAirports.map(a=>[a.id,a])),fleet=new Map(p.fleet.map(a=>[a.id,a]));
 const since=previous?.economySince??runtime.economySince??lifecycle.cursor;
 for(const [key,r] of Object.entries(records)){
  const a=airports.get(r.originId),b=airports.get(r.destinationId),route=r.historicalRoute??routes.get(r.routeId);
  // A dated flight with reservations keeps its published fare; changes
  // apply to other/new services. Completed history is never repriced.
  const prior=old[key]??r;
  const locked=prior.fares&&(prior.actual.OUT!=null||Object.values(prior.booking?.booked??{}).some(n=>n>0));
  const fares=locked?prior.fares:route?.fares??suggestedFares(distanceNm(a,b));
  const next={...r,fares};
  if(r.actual.OUT!=null&&r.actual.OUT>=since&&r.actual.IN!=null&&r.booking?.transported)next.settlement=flightSettlement(next,getAircraft(fleet.get(r.aircraftId)?.modelId),a,b);
  records[key]=next;
 }
 const net=Object.values(records).reduce((n,r)=>n+(r.settlement?.net??0),0);
 if(!valid(net))throw Error("Operating ledger limit reached");
 return {...runtime,economyVersion:ECONOMY_VERSION,economySince:since,lifecycle:{...lifecycle,records}};
}
export function operatingNet(runtime){return Object.values(runtime?.lifecycle?.records??{}).reduce((n,r)=>n+(r.settlement?.net??0),0);}
export function restoreEconomy(raw,runtime){
 if(raw.economyVersion==null){if(Object.values(runtime.lifecycle.records).some(r=>r.fares||r.settlement))throw Error("Missing economy version");return runtime;}
 if(raw.economyVersion!==ECONOMY_VERSION||!valid(raw.economySince)||raw.economySince<runtime.scenario.from||raw.economySince>runtime.lifecycle.cursor+1||runtime.bookingVersion!==1)throw Error("Invalid economy snapshot");
 const p=runtime.scenario.profile,airports=new Map(runtime.scenario.mappedAirports.map(a=>[a.id,a])),fleet=new Map(p.fleet.map(a=>[a.id,a]));
 for(const r of Object.values(runtime.lifecycle.records)){
  if(!validateFares(r.fares))throw Error("Missing dated fares");
  const expected=r.actual.OUT!=null&&r.actual.OUT>=raw.economySince&&r.booking?.transported?flightSettlement(r,getAircraft(fleet.get(r.aircraftId)?.modelId),airports.get(r.originId),airports.get(r.destinationId)):null;
  if(JSON.stringify(r.settlement??null)!==JSON.stringify(expected))throw Error("Invalid flight settlement");
 }
 return {...runtime,economyVersion:ECONOMY_VERSION,economySince:raw.economySince};
}
export function economyProfile(profile,runtime){
 const net=operatingNet(runtime),old=profile.operatingNetUsd??0;
 if(profile.balance!==null&&!valid(profile.balance+net-old))throw Error("Invalid cash balance");
 return {...profile,operatingNetUsd:net,balance:profile.balance===null?null:profile.balance+net-old};
}
export function applyEconomyProfile(profile,runtime){
 if(runtime.economyVersion==null)return {profile,runtime};
 const p=economyProfile(profile,runtime);
 return {profile:p,runtime:{...runtime,scenario:{...runtime.scenario,profile:{...runtime.scenario.profile,operatingNetUsd:p.operatingNetUsd,balance:p.balance}}}};
}
