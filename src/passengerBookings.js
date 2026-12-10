import {priceAdjustedRequests,validatePricing} from "./priceResponse.js";
import {validateFares} from "./ticketFares.js";
// BASE-03: deterministic aggregate ticket reservations (no cash settlement yet).
// One dated flight identity, four cabin classes, and actual OUT/IN milestones.
import {CABIN_CLASSES} from "./cabin.js";
import {MIN,DAY} from "./dispatchConstants.js";
export const BOOKING_VERSION=1,BOOKING_CLOSE_MS=30*MIN;
const ids=CABIN_CLASSES.map(c=>c.id),zero=()=>Object.fromEntries(ids.map(k=>[k,0]));
const sum=x=>ids.reduce((n,k)=>n+x[k],0);
const validCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
const curve=[[28,0],[14,.25],[7,.48],[3,.70],[1,.85],[.25,.95],[30/1440,1]];
export function bookingFraction(scheduled,at){
 const lead=(scheduled-at)/DAY;
 if(lead>=curve[0][0])return 0;
 for(let i=1;i<curve.length;i++){const [a,x]=curve[i-1],[b,y]=curve[i];if(lead>=b)return x+(y-x)*(a-lead)/(a-b);}
 return 1;
}
export function classDemand(total){
 if(!validCount(total))throw Error("Invalid passenger request count");
 const weights=[82,8,9,1],counts=weights.map(w=>Math.floor(total*w/100));
 const order=weights.map((w,i)=>({i,rest:total*w%100})).sort((a,b)=>b.rest-a.rest||a.i-b.i);
 for(let i=0,n=total-counts.reduce((a,b)=>a+b,0);i<n;i++)counts[order[i].i]++;
 return Object.fromEntries(ids.map((k,i)=>[k,counts[i]]));
}
export function flightBooking(r,at,since){
 if(r.actual.OUT!=null&&r.actual.OUT<since)return {version:BOOKING_VERSION,status:"untracked"};
 const d=r.demand;if(!d)throw Error("Passenger demand required before bookings");
 const close=Math.min(r.scheduled-BOOKING_CLOSE_MS,r.actual.OUT??Infinity);
 const cutoff=Math.min(at,close),requests=classDemand(d.scenarioRequests);
 // Cumulative pickup is deterministic, independent of checkpoint size.
 // Allocate each cabin independently; if a requested premium product is
 // absent entirely, its customers may choose economy instead.
 const offered={...requests};
 for(const k of ids.slice(1))if(d.seatsByClass[k]===0){offered.economy+=offered[k];offered[k]=0;}
 const potential=r.pricing?priceAdjustedRequests(offered,validateFares(r.fares)??(()=>{throw Error("Missing priced flight fares");})(),validatePricing(r.pricing).reference):offered;
 const fraction=bookingFraction(r.scheduled,cutoff);
 const requested=Object.fromEntries(ids.map(k=>[k,Math.floor(potential[k]*fraction+1e-9)]));
 const booked=Object.fromEntries(ids.map(k=>[k,Math.min(requested[k],d.seatsByClass[k])]));
 const denied=Object.fromEntries(ids.map(k=>[k,requested[k]-booked[k]]));
 const status=r.actual.IN!=null?"completed":r.actual.OUT!=null?"departed":r.aircraftId==null&&at>=r.scheduled?"unassigned":at>=close?"closed":"open";
 return {version:BOOKING_VERSION,status,requested,booked,denied,boarded:r.actual.OUT!=null?{...booked}:null,transported:r.actual.IN!=null?{...booked}:null};
}
export function reconcilePassengerBookings(runtime,previous=null,{edited=false,migrate=false}={}){
 const since=previous?.bookingSince??runtime.bookingSince??(runtime.lifecycle.cursor+(migrate?1:0));
 const records=runtime.lifecycle.records,old=previous?.lifecycle?.records??{},next={...records};
 const cancellations={...(previous?.bookingCancellations??runtime.bookingCancellations??{})};
 for(const [key,r] of Object.entries(records)){
  const booking=flightBooking(r,runtime.lifecycle.cursor,since);
  if(JSON.stringify(r.booking)!==JSON.stringify(booking))next[key]={...r,booking};
 }
 // An explicitly edited dated service can lose reservations. Count the
 // reduction once, including a removed service; no financial refund yet.
 if(edited)for(const [key,r] of Object.entries(old)){
  if(!r.booking?.booked||r.actual.OUT!=null)continue;
  const after=next[key]?.booking?.booked??zero();
  const diff=Object.fromEntries(ids.map(k=>[k,Math.max(0,r.booking.booked[k]-after[k])]));
  if(sum(diff)){
   const prior=cancellations[key]?.classes??zero();
   cancellations[key]={routeId:r.routeId,scheduled:r.scheduled,classes:Object.fromEntries(ids.map(k=>[k,prior[k]+diff[k]]))};
  }
 }
 if(Object.keys(cancellations).length>10000)throw Error("Booking cancellation history limit reached");
 return {...runtime,bookingVersion:BOOKING_VERSION,bookingSince:since,bookingCancellations:cancellations,lifecycle:{...runtime.lifecycle,records:next}};
}
export function restorePassengerBookings(raw,runtime){
 if(raw.bookingVersion==null)return runtime;
 const fail=()=>{throw Error("Invalid passenger booking snapshot");};
 if(raw.bookingVersion!==BOOKING_VERSION||runtime.demandVersion!==1||!Number.isSafeInteger(raw.bookingSince)||raw.bookingSince<runtime.scenario.from||raw.bookingSince>runtime.lifecycle.cursor+1||!raw.bookingCancellations||Array.isArray(raw.bookingCancellations)||typeof raw.bookingCancellations!=="object"||Object.keys(raw.bookingCancellations).length>10000)fail();
 for(const r of Object.values(runtime.lifecycle.records)){
  if(JSON.stringify(r.booking)!==JSON.stringify(flightBooking(r,runtime.lifecycle.cursor,raw.bookingSince)))fail();
 }
 for(const [key,c] of Object.entries(raw.bookingCancellations)){
  if(!c||!Number.isSafeInteger(c.routeId)||c.routeId<=0||!Number.isSafeInteger(c.scheduled)||c.scheduled<runtime.scenario.from||c.scheduled>=runtime.scenario.to||key!==c.routeId+":"+c.scheduled||!c.classes||Object.keys(c.classes).length!==ids.length||!ids.every(k=>validCount(c.classes[k]))||!sum(c.classes))fail();
 }
 return {...runtime,bookingVersion:BOOKING_VERSION,bookingSince:raw.bookingSince,bookingCancellations:raw.bookingCancellations};
}
export function bookingTotals(booking){
 if(!booking||booking.status==="untracked")return null;
 return {requested:sum(booking.requested),booked:sum(booking.booked),denied:sum(booking.denied),boarded:booking.boarded?sum(booking.boarded):null,transported:booking.transported?sum(booking.transported):null};
}
