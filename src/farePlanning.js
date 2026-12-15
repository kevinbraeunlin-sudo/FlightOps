// Transparent price scenarios, not automatic schedule changes.
import {suggestedFares,FARE_CLASSES} from "./ticketFares.js";
import {flightBooking,bookingTotals} from "./passengerBookings.js";
import {estimateFlightCosts} from "./flightEconomy.js";
import {classPoolAt,sumClasses,validClassPool} from "./routeClassDemand.js";
export function fareScenario({model,seatsByClass,nm,blockMinutes,dailyDemand,dailyClasses,departures,multiplier=1,fares:manual}){
 if(!model||!Number.isFinite(blockMinutes)||blockMinutes<=0||!Number.isSafeInteger(departures)||departures<1||!Number.isSafeInteger(dailyDemand)||dailyDemand<0)return null;
 const reference=suggestedFares(nm),fares=manual??Object.fromEntries(FARE_CLASSES.map(k=>[k,Math.max(1,Math.min(50000,Math.round(reference[k]*multiplier/5)*5))]));
 const seats=Object.values(seatsByClass).reduce((a,b)=>a+b,0);
 const perFlight=Math.floor(dailyDemand/departures),extra=dailyDemand%departures;
 let requested=0,booked=0,revenue=0,costs=0;
 const bookedByClass=Object.fromEntries(FARE_CLASSES.map(k=>[k,0])),requestedByClass={...bookedByClass};
 // Group identical per-flight class allocations; no duplicated daily demand.
 const groups=new Map();
 if(dailyClasses!=null){if(!validClassPool(dailyClasses,dailyDemand))throw Error("Invalid daily class demand");
  let offset=0;const boundaries=new Set([0,departures]);
  for(const k of FARE_CLASSES){const next=(offset+dailyClasses[k]%departures)%departures;boundaries.add(offset);boundaries.add(next);offset=next;}
  const edges=[...boundaries].sort((a,b)=>a-b);
  for(let i=0;i<edges.length-1;i++){const pool=classPoolAt(dailyClasses,edges[i],departures),key=JSON.stringify(pool);const previous=groups.get(key);groups.set(key,{count:(previous?.count??0)+edges[i+1]-edges[i],requests:sumClasses(pool),pool});}
 }else{groups.set("base",{count:departures-extra,requests:perFlight});groups.set("extra",{count:extra,requests:perFlight+1});}
 for(const {count,requests,pool} of groups.values()){
  if(!count)continue;
  const r={scheduled:0,actual:{},aircraftId:1,demand:{scenarioRequests:requests,...(pool?{scenarioByClass:pool}:{}),seatsByClass,seats},pricing:{version:1,reference},fares};
  const b=flightBooking(r,0,-1),tot=bookingTotals(b);
  const c=estimateFlightCosts(model,nm,blockMinutes/60,Math.max(0,blockMinutes-25)/60,tot.booked);
  requested+=count*tot.requested;booked+=count*tot.booked;
  for(const k of FARE_CLASSES){bookedByClass[k]+=count*b.booked[k];requestedByClass[k]+=count*b.requested[k];}
  revenue+=count*FARE_CLASSES.reduce((n,k)=>n+b.booked[k]*fares[k],0);
  costs+=count*Object.values(c.costs).reduce((n,k)=>n+k,0);
 }
 return {fares,multiplier,requested,booked,bookedByClass,requestedByClass,seats:seats*departures,revenue,costs,net:revenue-costs,loadFactor:seats?booked/(seats*departures):null};
}
export function recommendFares(input){
 const candidates=Array.from({length:25},(_,i)=>fareScenario({...input,multiplier:(50+5*i)/100,fares:undefined})).filter(Boolean);
 return candidates.sort((a,b)=>b.net-a.net||a.multiplier-b.multiplier)[0]??null;
}
