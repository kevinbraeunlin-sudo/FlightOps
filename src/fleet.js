import {validateCabin,migrateCabin,validateStoredCabin} from "./cabin.js";
import {airlineCabin,supportsAirlineCabin,saveAirlineCabin} from "./airlineCabins.js";
import {getAircraft} from "./aircraft.js";
import {validateOptions,orderQuote,validateOrderTaxiSpeed} from "./aircraftOrder.js";
import {validateHomebase} from "./homebase.js";
export const MAX_FLEET=500;
export function normalizeRegistration(value){
 if(typeof value!=="string")throw Error("Enter an aircraft registration");
 const reg=value.trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9-]{1,10}[A-Z0-9]$/.test(reg)||reg.includes("--")||!/[A-Z]/.test(reg))throw Error("Registration must contain 3–12 letters/numbers, optionally separated by hyphens");
 return reg;
}
// Treat punctuation variants as the same registration.
export const registrationKey=reg=>normalizeRegistration(reg).replaceAll("-","");
// FlightOps permits the City subsidiary livery for Lufthansa A320neo purchases,
 // without changing the actual operator or verified IF catalogue affiliation.
export function purchaseLiveries(model,airline){
 const city=model.id==="a320neo"&&airline==="DLH",ls=model.liveries.filter(l=>l.airline===airline||l.airline===null&&l.name==="Generic"||city&&l.id==="a320neo-screen-lufthansa-city");
 return city?ls.sort((a,b)=>Number(b.id==="a320neo-screen-lufthansa-city")-Number(a.id==="a320neo-screen-lufthansa-city")):ls;
}
export function preferredPurchaseLivery(model,airline){const choices=purchaseLiveries(model,airline);return choices.find(l=>l.airline!==null)||(model.maker==="Boeing"?choices.find(l=>l.name==="Generic"):null)||null;}
export function migrateLiveryId(modelId,airline,id){return modelId==="a320neo"&&airline==="DLH"&&id==="a320neo-screen-lufthansa"? "a320neo-screen-lufthansa-city":id;}
export function aircraftDataReady(model){return !!model&&(!model.weightSource||Number.isFinite(model.structuralMzfwKg)&&model.passengerWeightVerified&&!model.fuelReadingUncertain)&&[model.rangeNm,model.maxPassengers,model.cruiseMach,model.mtowKg,model.mlwKg,model.wingspanM,model.lengthM,model.fuelKg,model.cargoKg].every(x=>Number.isFinite(x));}
const validTime=n=>Number.isSafeInteger(n)&&n>=Date.UTC(2000,0,1)&&n<=Date.UTC(2100,0,1);
export function validateFleet(value,airline){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>MAX_FLEET)throw Error("Invalid fleet");
 const ids=new Set(),regs=new Set();
 return value.map(a=>{
  const model=getAircraft(a?.modelId);
  if(!a||!model?.marketEligible||!Number.isSafeInteger(a.id)||a.id<=0||ids.has(a.id)||!validTime(a.acquiredAt)||!Number.isSafeInteger(a.pricePaid)||a.pricePaid<=0)throw Error("Invalid aircraft record");
  if(a.testFunded!=null&&typeof a.testFunded!=="boolean")throw Error("Invalid test funding");
  const registration=normalizeRegistration(a.registration),key=registrationKey(registration);
  if(regs.has(key))throw Error("Duplicate aircraft registration");
  const liveryId=migrateLiveryId(model.id,airline,a.liveryId);if(liveryId!==null&&!purchaseLiveries(model,airline).some(l=>l.id===liveryId))throw Error("Invalid aircraft livery");
  const location=validateHomebase(a.location);
  if(!location||a.status!=="parked"||a.ownership!=="owned")throw Error("Invalid aircraft location or status");
  let order={};if(a.options!=null||a.purchaseBreakdown!=null){const options=validateOptions(model.id,a.options),b=a.purchaseBreakdown;if(!b||![b.base,b.equipment,b.cabin,b.total].every(v=>Number.isSafeInteger(v)&&v>=0)||b.base+b.equipment+b.cabin!==b.total||b.total!==a.pricePaid)throw Error("Invalid purchase breakdown");order={options,purchaseBreakdown:{base:b.base,equipment:b.equipment,cabin:b.cabin,total:b.total}};}
  ids.add(a.id);regs.add(key);
  if(a.maxTaxiSpeedKt!=null&&(!Number.isInteger(a.maxTaxiSpeedKt)||a.maxTaxiSpeedKt<10||a.maxTaxiSpeedKt>35))throw Error("Invalid maximum taxi speed");
  return {id:a.id,modelId:model.id,registration,liveryId,location,status:"parked",ownership:"owned",acquiredAt:a.acquiredAt,pricePaid:a.pricePaid,...(a.maxTaxiSpeedKt!=null?{maxTaxiSpeedKt:a.maxTaxiSpeedKt}:{}),cabin:a.cabin==null?null:a.cabinVersion===2?validateStoredCabin(model,a.cabin):migrateCabin(model,a.cabin),cabinVersion:2,...(a.testFunded===true?{testFunded:true}:{}),...order};
 });
}
export function fleetInvestment(fleet){
 const total=fleet.reduce((sum,a)=>sum+a.pricePaid,0);
 if(!Number.isSafeInteger(total))throw Error("Invalid fleet investment");
 return total;
}
export function validateFleetBalance(startingCapital,balance,fleet,operatingNetUsd=0){
 if(!Number.isSafeInteger(operatingNetUsd))throw Error("Invalid operating result");
 const invested=fleetInvestment(fleet.filter(a=>!a.testFunded));
 if(startingCapital===null){if(balance!==null)throw Error("Sandbox balance must be unlimited");return null;}
 if(!Number.isSafeInteger(balance)||(operatingNetUsd>=0&&balance<0)||balance!==startingCapital-invested+operatingNetUsd)throw Error("Invalid airline finances");
 return balance;
}
export function purchaseAircraft(profile,action,now){
 if(!profile?.homebase)throw Error("Choose a homebase before purchasing aircraft");
 const model=getAircraft(action.modelId);
 if(!model?.marketEligible||!Number.isSafeInteger(model.gamePriceUsd)||model.gamePriceUsd<=0)throw Error("Aircraft is not offered for purchase");
 const fleet=validateFleet(profile.fleet,profile.airlineIcao),balance=validateFleetBalance(profile.startingCapital,profile.balance,fleet,profile.operatingNetUsd??0);
 if(fleet.length>=MAX_FLEET)throw Error("Prototype fleet limit reached");
 const registration=normalizeRegistration(action.registration);
 if(fleet.some(a=>registrationKey(a.registration)===registrationKey(registration)))throw Error("Registration already in use");
 if(action.liveryId!==null&&!purchaseLiveries(model,profile.airlineIcao).some(l=>l.id===action.liveryId))throw Error("Choose an indexed airline or generic livery, or leave unassigned");
 const cabin=validateCabin(model,action.cabin===undefined?airlineCabin(profile,model):action.cabin),options=validateOptions(model.id,action.options),quote=orderQuote(model,cabin,options);
 const testFunded=profile.unlimitedTestFunds===true;
 if(!testFunded&&balance!==null&&balance<quote.total)throw Error("Insufficient funds");
 if(!validTime(now))throw Error("Invalid purchase date");
 const id=Math.max(0,...fleet.map(a=>a.id))+1;
 const maxTaxiSpeedKt=validateOrderTaxiSpeed(action.maxTaxiSpeedKt??fleet.find(a=>a.modelId===model.id)?.maxTaxiSpeedKt);
 const record={id,modelId:model.id,registration,liveryId:action.liveryId,location:validateHomebase(profile.homebase),status:"parked",ownership:"owned",acquiredAt:now,pricePaid:quote.total,cabin,cabinVersion:2,options,purchaseBreakdown:quote,...(maxTaxiSpeedKt!=null?{maxTaxiSpeedKt}:{}),...(testFunded?{testFunded:true}:{})};
 const firstOfType=!fleet.some(a=>a.modelId===model.id);
 const configured=supportsAirlineCabin(model)&&(firstOfType||action.makeAirlineStandard===true)?saveAirlineCabin(profile,{modelId:model.id,cabin}):profile;
 return {...configured,fleet:[...fleet,record],balance:balance===null?null:testFunded?balance:balance-quote.total};
}
export function changeAircraftLivery(profile,action){
 const fleet=validateFleet(profile.fleet,profile.airlineIcao);
 const a=fleet.find(x=>x.id===action.id);
 if(!a)throw Error("Aircraft not found");
 if(action.liveryId!==null&&!purchaseLiveries(getAircraft(a.modelId),profile.airlineIcao).some(l=>l.id===action.liveryId))throw Error("Invalid aircraft livery");
 return {...profile,fleet:fleet.map(x=>x.id===a.id?{...x,liveryId:action.liveryId}:x)};
}

export function changeAircraftCabin(profile,action){
 const fleet=validateFleet(profile.fleet,profile.airlineIcao),a=fleet.find(x=>x.id===action.id);
 if(!a||a.status!=="parked")throw Error("Aircraft must be parked to configure cabin");
 const cabin=validateCabin(getAircraft(a.modelId),action.cabin);
 return {...profile,fleet:fleet.map(x=>x.id===a.id?{...x,cabin,cabinVersion:2}:x)};
}

// All aircraft in an order share the configuration; either the entire order succeeds or nothing is persisted.
export function purchaseAircraftBatch(profile,action,now){
 if(!Array.isArray(action.registrations)||action.registrations.length<1||action.registrations.length>50)throw Error("Choose 1–50 unique registrations");
 let next=profile;for(const registration of action.registrations)next=purchaseAircraft(next,{...action,registration},now);return next;
}

export function changeAircraftTaxiSpeed(profile,action){const fleet=validateFleet(profile.fleet,profile.airlineIcao);if(!fleet.some(a=>a.id===action.id)||!Number.isInteger(action.speedKt)||action.speedKt<10||action.speedKt>35)throw Error("Choose an owned aircraft and taxi speed of 10–35 kt");return {...profile,fleet:fleet.map(a=>a.id===action.id?{...a,maxTaxiSpeedKt:action.speedKt}:a)};}

 // Mixed-type checkout uses the same canonical per-aircraft transaction.
 // Nothing mutates the input; one failed line aborts the entire order.
export function purchaseAircraftCart(profile,action,now){
 if(action.confirmed!==true||!Array.isArray(action.orders)||action.orders.length<1||action.orders.length>MAX_FLEET)throw Error("Confirm a nonempty aircraft cart");
 const stands=action.orders.flatMap(o=>Array.isArray(o?.deliveryStandIds)?o.deliveryStandIds:[]);
 if(!Array.isArray(action.deliveryStandIds)||JSON.stringify(stands)!==JSON.stringify(action.deliveryStandIds)||new Set(stands).size!==stands.length)throw Error("Select distinct delivery stands for the entire cart");
 let next=profile;
 for(const o of action.orders){
  if(!Array.isArray(o?.registrations)||!Array.isArray(o.deliveryStandIds)||o.deliveryStandIds.length!==o.registrations.length||o.deliveryStandIds.some(id=>typeof id!=="string"||!id))throw Error("Every aircraft needs a delivery stand");
  next=purchaseAircraftBatch(next,o,now);
 }
 return next;
}
export function cartAction(orders){return {type:"purchaseAircraftCart",confirmed:true,orders,deliveryStandIds:orders.flatMap(o=>o.deliveryStandIds)};}
export function previewAircraftCart(profile,orders){
 if(!orders.length)return {profile,total:0,quantity:0,queued:[]};
 const next=purchaseAircraftCart(profile,cartAction(orders),Math.max(profile.createdAt,...(profile.fleet||[]).map(a=>a.acquiredAt)));
 const added=next.fleet.slice((profile.fleet||[]).length),stands=orders.flatMap(o=>o.deliveryStandIds);
 return {profile:next,total:added.reduce((s,a)=>s+a.pricePaid,0),quantity:added.length,queued:added.map((a,i)=>({aircraftId:a.id,standId:stands[i]}))};
}
