import {createLegacySettlementWeightMemo} from "./settlementValidationMemo.js";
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
export function flightSettlement(r,model,origin,destination,basis=null){
 if(r.actual.IN==null||!r.booking?.transported||!r.fares)return null;
 const hours=(r.actual.IN-r.actual.OUT)/3600000,airHours=(r.actual.ON-r.actual.OFF)/3600000,nm=basis?.distanceNm??distanceNm(origin,destination);
 if(!model||!Number.isFinite(hours)||hours<0||!Number.isFinite(airHours)||airHours<0)throw Error("Invalid flight cost inputs");
 const pax=sum(r.booking.transported),revenue=FARE_CLASSES.reduce((n,k)=>n+r.fares[k]*r.booking.transported[k],0);
 const {fuelKg,costs}=estimateFlightCosts(basis?{...model,mtowKg:basis.mtowKg}:model,nm,hours,airHours,pax);
 return {version:ECONOMY_VERSION,at:r.actual.IN,revenue,costs,fuelKg,net:revenue-sum(costs)};
}
// Compare the numeric ledger fields, not JSON property insertion order.
const COST_KEYS=["fuel","airport","handling","operations"];
function sameSettlement(a,b){
 if(a==null||b==null)return a==null&&b==null;
 if(typeof a!=="object"||Object.keys(a).length!==6||!a.costs||Object.keys(a.costs).length!==4)return false;
 return ["version","at","revenue","fuelKg","net"].every(k=>Number.isSafeInteger(a[k])&&a[k]===b[k])&&COST_KEYS.every(k=>Number.isSafeInteger(a.costs[k])&&a.costs[k]===b.costs[k]);
}
const makeSettlementBasis=(model,a,b)=>({version:1,modelId:model.id,mtowKg:model.mtowKg??75000,distanceNm:distanceNm(a,b)});
function validBasis(b,model){
 return !!b&&Object.keys(b).length===4&&b.version===1&&b.modelId===model?.id&&Number.isFinite(b.mtowKg)&&b.mtowKg>0&&b.mtowKg<=1000000&&Number.isFinite(b.distanceNm)&&b.distanceNm>=0&&b.distanceNm<=11000;
}
function sameBasis(a,b){return a==null&&b==null||!!a&&!!b&&["version","modelId","mtowKg","distanceNm"].every(k=>a[k]===b[k]);}
// Historical v1 entries had no cost basis. In addition to known release
// inputs, reconstruct an integer effective weight ONLY if all six ledger
// fields and all four costs match the original formula exactly. Handling
// bounds the search to at most 227 kg; the other independent formulas,
// actual milestones, fares and manifest must all agree. Never invent a
// missing entry or alter cash. The ledger-total guard remains in POE restore.
const findLegacySettlementWeight=createLegacySettlementWeightMemo();
function legacyMatches(r,model,origin,destination,saved){
 if(!model||!saved?.costs||!Number.isSafeInteger(saved.costs.handling)||saved.version!==1||!r.booking?.transported)return false;
 const pax=sum(r.booking.transported),lo=(saved.costs.handling-.5-400-5*pax)/350,hi=(saved.costs.handling+.5-400-5*pax)/350;
 if(!Number.isFinite(lo)||hi<.35||lo>1000000/79000)return false;
 const start=Math.max(27650,Math.ceil(lo*79000-1e-8)),end=Math.min(1000000,Math.floor(hi*79000+1e-8));
 if(end-start>228)return false;
 const pairs=[[origin,destination]];
 if(r.historicalRoute?.origin?.id===r.originId&&r.historicalRoute?.destination?.id===r.destinationId)pairs.push([r.historicalRoute.origin,r.historicalRoute.destination]);
 for(const [a,b] of pairs){
  if(![a?.lat,a?.lng,b?.lat,b?.lng].every(Number.isFinite))continue;
  const nm=distanceNm(a,b),key=JSON.stringify([model.id,r.routeId,r.scheduled,a.lat,a.lng,b.lat,b.lng]);
  if(findLegacySettlementWeight(key,start,end,weight=>sameSettlement(saved,flightSettlement(r,model,a,b,{mtowKg:weight,distanceNm:nm}))))return true;
 }
 return false;
}
function validateFlightSettlement(r,model,origin,destination,since){
 const eligible=r.actual.OUT!=null&&r.actual.OUT>=since&&r.actual.IN!=null&&r.booking?.transported;
 const saved=r.settlement??null,basis=r.settlementBasis;
 const fail=reason=>{throw Error("Invalid flight settlement · "+(r.number??"Route "+r.routeId)+" · "+(model?.id??"unknown model")+" · "+new Date(r.scheduled).toISOString()+" · "+reason);};
 if(!eligible){if(saved!==null||basis!=null)fail("unexpected completed entry");return saved;}
 if(saved==null)fail("missing completed entry");
 if(basis!=null){
  if(!validBasis(basis,model)||!sameSettlement(saved,flightSettlement(r,model,origin,destination,basis)))fail("recorded cost basis mismatch");
  return saved;
 }
 if(sameSettlement(saved,flightSettlement(r,model,origin,destination)))return saved;
 if(saved?.version===ECONOMY_VERSION&&model&&Object.hasOwn(BOEING_V1_SETTLEMENT_MTOW,model.id)){
  for(const mtowKg of BOEING_V1_SETTLEMENT_MTOW[model.id]){
   if(sameSettlement(saved,flightSettlement(r,{...model,mtowKg},origin,destination)))return saved;
  }
 }
 if(legacyMatches(r,model,origin,destination,saved))return saved;
 fail("legacy cost inputs do not reconcile");
}
export function reconcileEconomy(runtime,previous=null){
 const {scenario,lifecycle}=runtime,p=scenario.profile,old=previous?.lifecycle?.records??{},records={...lifecycle.records};
 const routes=new Map(p.routes.map(r=>[r.id,r])),airports=new Map(scenario.mappedAirports.map(a=>[a.id,a])),fleet=new Map(p.fleet.map(a=>[a.id,a]));
 const since=previous?.economySince??runtime.economySince??lifecycle.cursor;
 // Accumulate in the existing key order; avoid a second full record traversal.
 let net=0;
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
   if(prior.settlement!=null&&r.settlement!=null&&!sameSettlement(prior.settlement,r.settlement))throw Error("Invalid flight settlement");
   next.settlement=prior.settlement??r.settlement;
   if(prior.settlementBasis!=null&&r.settlementBasis!=null&&!sameBasis(prior.settlementBasis,r.settlementBasis))throw Error("Invalid flight settlement · changed cost basis");
   if(prior.settlementBasis!=null)next.settlementBasis=prior.settlementBasis;
   validateFlightSettlement(next,model,a,b,since);
  }else if(r.actual.OUT!=null&&r.actual.OUT>=since&&r.actual.IN!=null&&r.booking?.transported){next.settlementBasis=makeSettlementBasis(model,a,b);next.settlement=flightSettlement(next,model,a,b,next.settlementBasis);}
  records[key]=next;
  net+=next.settlement?.net??0;
 }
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
