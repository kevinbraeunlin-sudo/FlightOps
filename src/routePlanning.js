import {cabinStats} from "./cabin.js";
import {airlineCabin,hasAirlineCabin} from "./airlineCabins.js";
import {weightBalance} from "./weightBalance.js";
// Pure simulation scenarios; no demand forecast or performance certification.
export function departuresOnDay(legs,originId,destinationId,day){
 return legs.filter(r=>r.enabled&&r.origin?.id===originId&&r.destination?.id===destinationId&&r.days.includes(day)).length;
}
export function aircraftCabinChoices(profile,model){
 const entries=[{key:"standard",label:hasAirlineCabin(profile,model.id)?"Airline standard":(profile.fleet||[]).some(a=>a.modelId===model.id&&a.cabin)?"Airline standard · existing aircraft":"Airline standard · factory default",cabin:airlineCabin(profile,model)}];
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
