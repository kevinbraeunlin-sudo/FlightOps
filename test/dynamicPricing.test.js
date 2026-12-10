import test from "node:test";
import assert from "node:assert/strict";
import {priceDemandFactor,priceAdjustedRequests} from "../src/priceResponse.js";
import {suggestedFares} from "../src/ticketFares.js";
import {flightBooking,bookingTotals,reconcilePassengerBookings} from "../src/passengerBookings.js";
import {preparePublishedFares} from "../src/flightEconomy.js";
import {fareScenario,recommendFares} from "../src/farePlanning.js";
import {getAircraft} from "../src/aircraft.js";
import {distanceNm} from "../src/schedule.js";
const a={id:1,lat:48.35,lng:11.78},b={id:2,lat:50.86,lng:7.14},nm=distanceNm(a,b),reference=suggestedFares(nm);
const at=Date.UTC(2026,11,15,12),DAY=86400000,key="1:"+at;
const seatsByClass={economy:120,premium:20,business:16,first:4},seats=160;
const r={routeId:1,originId:1,destinationId:2,scheduled:at,aircraftId:1,actual:{},demand:{scenarioRequests:200,seatsByClass,seats}};
const scaled=n=>Object.fromEntries(Object.entries(reference).map(([k,v])=>[k,Math.max(1,Math.round(v*n))]));
const rt=(record,fares,atCursor=at-DAY)=>({scenario:{profile:{routes:[{id:1,origin:a,destination:b,fares}]},mappedAirports:[a,b]},lifecycle:{cursor:atCursor,records:{[key]:record}}});
test("elasticity is monotone, neutral at standard fare, capped for discount and tends to zero at excessive fares",()=>{
 for(const k of Object.keys(reference)){
  assert.equal(priceDemandFactor(reference[k],reference[k],k),1);
  assert.ok(priceDemandFactor(reference[k]*.8,reference[k],k)>1);
  assert.ok(priceDemandFactor(reference[k]*1.2,reference[k],k)<1);
  assert.ok(priceDemandFactor(1,reference[k],k)<=1.65);
  assert.ok(priceDemandFactor(50000,reference[k],k)<.001);
 }
 assert.ok(priceDemandFactor(150,100,"economy")<priceDemandFactor(150,100,"business"));
 const p={economy:100,premium:10,business:10,first:2};
 assert.deepEqual(priceAdjustedRequests(p,reference,reference),p);
});
test("actual flight reservations respond to published fares before capacity limits",()=>{
 const calc=n=>flightBooking({...r,fares:scaled(n),pricing:{version:1,reference}},at,at-DAY);
 const low=bookingTotals(calc(.7)),normal=bookingTotals(calc(1)),high=bookingTotals(calc(1.5));
 assert.ok(low.requested>normal.requested&&normal.requested>high.requested);
 assert.ok(low.booked>=normal.booked&&normal.booked>high.booked);
 assert.ok(low.booked<=seats);
 for(const k of Object.keys(reference))assert.ok(calc(.7).booked[k]<=seatsByClass[k]);
 assert.equal(bookingTotals(flightBooking(r,at,at-DAY)).requested,200);
});
test("published dated fares lock with bookings; legacy flights retain old booking model",()=>{
 const start=preparePublishedFares(rt(r,reference)),booked=reconcilePassengerBookings(start);
 const published=booked.lifecycle.records[key];assert.ok(published.booking.booked.economy>0);
 const edited=preparePublishedFares(rt(r,scaled(2)),booked);
 assert.deepEqual(edited.lifecycle.records[key].fares,reference);
 const after=reconcilePassengerBookings(edited,booked,{edited:true});
 assert.deepEqual(after.lifecycle.records[key].booking,published.booking);
 assert.deepEqual(after.bookingCancellations,{});
 const legacy={...r,fares:reference,booking:flightBooking(r,at-DAY,at-DAY)};
 const old=preparePublishedFares(rt(legacy,scaled(2)));
 assert.equal(old.lifecycle.records[key].pricing,undefined);
 assert.deepEqual(old.lifecycle.records[key].booking,legacy.booking);
});
test("recommendation uses the same class booking model and maximizes estimated net among bounded scenarios",()=>{
 const input={model:getAircraft("a320neo"),seatsByClass,nm,blockMinutes:75,dailyDemand:450,departures:3};
 const low=fareScenario({...input,multiplier:.6}),high=fareScenario({...input,multiplier:1.6});
 assert.ok(low.requested>high.requested);assert.ok(low.booked<=480);assert.equal(low.net,low.revenue-low.costs);
 const best=recommendFares(input);assert.ok(best);assert.ok(best.multiplier>=.5&&best.multiplier<=1.7);
 for(let i=0;i<25;i++)assert.ok(best.net>=fareScenario({...input,multiplier:(50+5*i)/100}).net);
 assert.equal(recommendFares({...input,departures:0}),null);
});
