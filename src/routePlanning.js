import {cabinStats} from "./cabin.js";
import {planningStandardCabin,hasAirlineCabin} from "./airlineCabins.js";
import {weightBalance} from "./weightBalance.js";
// Pure simulation scenarios; no demand forecast or performance certification.
export function departuresOnDay(legs,originId,destinationId,day){
 return legs.filter(r=>r.enabled&&r.origin?.id===originId&&r.destination?.id===destinationId&&r.days.includes(day)).length;
}
export function aircraftCabinChoices(profile,model){
 const entries=[{key:"standard",label:hasAirlineCabin(profile,model.id)?"Airline standard":(profile.fleet||[]).some(a=>a.modelId===model.id&&a.cabin)?"Airline standard · existing aircraft":"Suggested standard",cabin:planningStandardCabin(profile,model)}];
 (profile.aircraftTemplates||[]).filter(t=>t.modelId===model.id).forEach(t=>entries.push({key:"template:"+t.name,label:"Template · "+t.name,cabin:t.cabin,options:t.options}));
 (profile.fleet||[]).filter(a=>a.modelId===model.id&&a.cabin).forEach(a=>entries.push({key:"aircraft:"+a.id,label:"Owned · "+a.registration,cabin:a.cabin,options:a.options}));
 return entries;
}
export function compareRouteAircraft(model,cabin,{demand=null,departures,distanceNm}){
 if(demand!==null&&(!Number.isSafeInteger(demand)||demand<0)||!Number.isSafeInteger(departures)||departures<0||!Number.isFinite(distanceNm)||distanceNm<0)throw Error("Invalid route scenario");
 const stats=cabinStats(model,cabin),seats=stats.total,capacity=seats*departures;
 const served=demand===null?null:Math.min(demand,capacity);
 return {seats,capacity,served,unserved:demand===null?null:demand-served,spare:demand===null?null:capacity-served,coverage:demand>0?served/demand:null,loadFactor:demand!==null&&capacity>0?served/capacity:null,minFlights:demand!==null&&seats>0?Math.ceil(demand/seats):null,passengersPerFlight:demand!==null&&departures>0?Math.min(seats,Math.ceil(demand/departures)):null,rangeStatus:!Number.isFinite(model.rangeNm)||model.rangeNm<=0?"unknown":distanceNm>model.rangeNm?"exceeds":"within-reference",rangeMargin:Number.isFinite(model.rangeNm)&&model.rangeNm>0?model.rangeNm-distanceNm:null};
}
export function routeWeightPreview(model,comparison,{cargoKg=0,fuelKg=null,taxiFuelKg=null,tripFuelKg=null}={}){
 if(comparison.passengersPerFlight===null)return null;
 const complete=[fuelKg,taxiFuelKg,tripFuelKg].every(x=>x!==null);
 const result=weightBalance(model,{passengers:comparison.passengersPerFlight,cargoKg,fuelKg:complete?fuelKg:0,taxiFuelKg:complete?taxiFuelKg:0,tripFuelKg:complete?tripFuelKg:0,seatLimit:comparison.seats});
 return result?{...result,complete}:null;
}

// Load-first among economically viable aircraft that can serve nearly the
// same number of passengers as the best viable candidate. A tiny full cabin
// is not automatically preferred over a model covering much more demand.
export function rankStandardAircraft(options,{minCoverage=.90}={}){
 const viable=options.filter(x=>x.net>0&&x.booked>0&&x.seats>0);
 const maxBooked=Math.max(0,...viable.map(x=>x.booked));
 return viable.filter(x=>x.booked>=Math.ceil(maxBooked*minCoverage)).sort((a,b)=>
  b.booked/b.seats-a.booked/a.seats||b.booked-a.booked||b.net-a.net||Number(!!b.owned)-Number(!!a.owned)||String(a.modelId).localeCompare(String(b.modelId)));
}
