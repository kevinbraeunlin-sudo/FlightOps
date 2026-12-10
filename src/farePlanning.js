// Transparent price scenarios, not automatic schedule changes.
import {suggestedFares,FARE_CLASSES} from "./ticketFares.js";
import {flightBooking,bookingTotals} from "./passengerBookings.js";
import {estimateFlightCosts} from "./flightEconomy.js";
export function fareScenario({model,seatsByClass,nm,blockMinutes,dailyDemand,departures,multiplier=1,fares:manual}){
 if(!model||!Number.isFinite(blockMinutes)||blockMinutes<=0||!Number.isSafeInteger(departures)||departures<1||!Number.isSafeInteger(dailyDemand)||dailyDemand<0)return null;
 const reference=suggestedFares(nm),fares=manual??Object.fromEntries(FARE_CLASSES.map(k=>[k,Math.max(1,Math.min(50000,Math.round(reference[k]*multiplier/5)*5))]));
 const seats=Object.values(seatsByClass).reduce((a,b)=>a+b,0);
 const perFlight=Math.floor(dailyDemand/departures),extra=dailyDemand%departures;
 let requested=0,booked=0,revenue=0,costs=0;
 // At most two distinct integer allocations regardless of daily frequency.
 for(const [count,requests] of [[departures-extra,perFlight],[extra,perFlight+1]]){
  if(!count)continue;
  const r={scheduled:0,actual:{},aircraftId:1,demand:{scenarioRequests:requests,seatsByClass,seats},pricing:{version:1,reference},fares};
  const b=flightBooking(r,0,-1),tot=bookingTotals(b);
  const c=estimateFlightCosts(model,nm,blockMinutes/60,Math.max(0,blockMinutes-25)/60,tot.booked);
  requested+=count*tot.requested;booked+=count*tot.booked;
  revenue+=count*FARE_CLASSES.reduce((n,k)=>n+b.booked[k]*fares[k],0);
  costs+=count*Object.values(c.costs).reduce((n,k)=>n+k,0);
 }
 return {fares,multiplier,requested,booked,seats:seats*departures,revenue,costs,net:revenue-costs,loadFactor:seats?booked/(seats*departures):null};
}
export function recommendFares(input){
 const candidates=Array.from({length:25},(_,i)=>fareScenario({...input,multiplier:(50+5*i)/100,fares:undefined})).filter(Boolean);
 return candidates.sort((a,b)=>b.net-a.net||a.multiplier-b.multiplier)[0]??null;
}
