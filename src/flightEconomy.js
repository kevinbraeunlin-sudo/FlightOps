import {PRICE_MODEL,validatePricing} from "./priceResponse.js";
// Cash recognition at actual IN only: reservations are unpaid until
// completion, so canceled reservations release commitments, not cash refunds.
import {suggestedFares,validateFares,FARE_CLASSES} from "./ticketFares.js";
import {distanceNm} from "./schedule.js";
import {getAircraft} from "./aircraft.js";
import {BOEING_V1_SETTLEMENT_MTOW} from "./flightEconomyHistory.js";
export const ECONOMY_VERSION=1;
const sum=(a)=>Object.values(a).reduce((n,x)=>n+x,0);
const valid=n=>Number.isSafeInteger(n);
// Shared estimate for planning and actual-time settlement.
export function estimateFlightCosts(model,nm,hours,airHours,pax){
 if(!model||![nm,hours,airHours,pax].every(n=>Number.isFinite(n)&&n>=0)||airHours>hours)throw Error("Invalid flight cost inputs");
 const scale=Math.max(.35,(model.mtowKg??75000)/79000);
 const fuelKg=Math.round(350*scale+airHours*2350*Math.pow(scale,.85)+Math.max(0,hours-airHours)*500*scale);
 const costs={fuel:Math.round(fuelKg*.85),airport:Math.round(500+750*scale+nm*.18*scale),handling:Math.round(400+350*scale+5*pax),operations:Math.round(hours*2100*Math.pow(scale,.7))};
 return {fuelKg,costs};
}
export function publishedFareLocked(r){return !!r?.fares&&(!r.pricing||r.actual?.OUT!=null||Object.values(r.booking?.booked??{}).some(n=>n>0)||r.booking?.status==="closed"||r.booking?.status==="unassigned");}
// Only newly published flights adopt elasticity. Already published legacy
// records keep their model, and a flight with reservations keeps its fare.
export function preparePublishedFares(runtime,previous=null){
 const {scenario,lifecycle}=runtime,p=scenario.profile,old=previous?.lifecycle?.records??{},records={...lifecycle.records};
 const routes=new Map(p.routes.map(r=>[r.id,r])),airports=new Map(scenario.mappedAirports.map(a=>[a.id,a]));
 for(const [key,r] of Object.entries(records)){
  const prior=old[key]??r;
  if(!prior.pricing&&(prior.fares||prior.booking||r.actual.OUT!=null))continue;
  const reference=prior.pricing?.reference??suggestedFares(distanceNm(airports.get(r.originId),airports.get(r.destinationId)));
  const pricing=prior.pricing??{version:PRICE_MODEL,reference};
  const locked=publishedFareLocked(prior);
  const fares=locked?prior.fares:(r.historicalRoute??routes.get(r.routeId))?.fares??reference;
  records[key]={...r,pricing,fares};
 }
 return {...runtime,lifecycle:{...lifecycle,records}};
}
export function flightSettlement(r,model,origin,destination){
 if(r.actual.IN==null||!r.booking?.transported||!r.fares)return null;
 const hours=(r.actual.IN-r.actual.OUT)/3600000,airHours=(r.actual.ON-r.actual.OFF)/3600000,nm=distanceNm(origin,destination);
 if(!model||!Number.isFinite(hours)||hours<0||!Number.isFinite(airHours)||airHours<0)throw Error("Invalid flight cost inputs");
 const pax=sum(r.booking.transported),revenue=FARE_CLASSES.reduce((n,k)=>n+r.fares[k]*r.booking.transported[k],0);
 const {fuelKg,costs}=estimateFlightCosts(model,nm,hours,airHours,pax);
 return {version:ECONOMY_VERSION,at:r.actual.IN,revenue,costs,fuelKg,net:revenue-sum(costs)};
}
// A completed settlement is an immutable ledger entry. Validate the entire
// entry against the exact published cost formula and known historical inputs.
// Do not accept arbitrary old costs, change cash, or discard a settlement.
function validateFlightSettlement(r,model,origin,destination,since){
 const eligible=r.actual.OUT!=null&&r.actual.OUT>=since&&r.actual.IN!=null&&r.booking?.transported;
 const saved=r.settlement??null,expected=eligible?flightSettlement(r,model,origin,destination):null;
 if(JSON.stringify(saved)===JSON.stringify(expected))return saved;
 if(eligible&&saved?.version===ECONOMY_VERSION&&model&&Object.hasOwn(BOEING_V1_SETTLEMENT_MTOW,model.id)){
  for(const mtowKg of BOEING_V1_SETTLEMENT_MTOW[model.id]){
   const historical=flightSettlement(r,{...model,mtowKg},origin,destination);
   if(JSON.stringify(saved)===JSON.stringify(historical))return saved;
  }
 }
 throw Error("Invalid flight settlement");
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
  const locked=publishedFareLocked(prior);
  const fares=r.pricing?r.fares:locked?prior.fares:route?.fares??suggestedFares(distanceNm(a,b));
  const next={...r,fares};
  const model=getAircraft(fleet.get(r.aircraftId)?.modelId);
  if(prior.settlement!=null||r.settlement!=null){
   if(prior.settlement!=null&&r.settlement!=null&&JSON.stringify(prior.settlement)!==JSON.stringify(r.settlement))throw Error("Invalid flight settlement");
   next.settlement=prior.settlement??r.settlement;
   validateFlightSettlement(next,model,a,b,since);
  }else if(r.actual.OUT!=null&&r.actual.OUT>=since&&r.actual.IN!=null&&r.booking?.transported)next.settlement=flightSettlement(next,model,a,b);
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
  if(r.pricing){validatePricing(r.pricing);const reference=suggestedFares(distanceNm(airports.get(r.originId),airports.get(r.destinationId)));if(JSON.stringify(r.pricing.reference)!==JSON.stringify(reference))throw Error("Invalid reference fares");}
  validateFlightSettlement(r,getAircraft(fleet.get(r.aircraftId)?.modelId),airports.get(r.originId),airports.get(r.destinationId),raw.economySince);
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
