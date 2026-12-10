import test from "node:test";
import assert from "node:assert/strict";
import {bookingFraction,classDemand,flightBooking,reconcilePassengerBookings,restorePassengerBookings,bookingTotals} from "../src/passengerBookings.js";
const DAY=86400000,MIN=60000,STD=Date.UTC(2026,11,15,12);
const seatsByClass={economy:100,premium:8,business:12,first:0};
const record={routeId:1,scheduled:STD,aircraftId:5,actual:{},demand:{scenarioRequests:200,seatsByClass,seats:120}};
const key="1:"+STD;
const rt=(at,r=record)=>({demandVersion:1,scenario:{from:STD-30*DAY,to:STD+DAY},lifecycle:{cursor:at,records:r?{[key]:r}:{}}});
test("booking curve is monotone and closes 30 minutes before STD",()=>{
 let last=0;
 for(let h=30*24;h>=0;h--){const f=bookingFraction(STD,STD-h*60*MIN);assert.ok(f>=last&&f<=1);last=f;}
 assert.equal(bookingFraction(STD,STD-28*DAY),0);
 assert.equal(bookingFraction(STD,STD-30*MIN),1);
 for(let n=0;n<100;n++)assert.equal(Object.values(classDemand(n)).reduce((a,b)=>a+b,0),n);
 const early=flightBooking(record,STD-7*DAY,STD-30*DAY),closed=flightBooking(record,STD-30*MIN,STD-30*DAY);
 assert.ok(bookingTotals(early).booked<bookingTotals(closed).booked);
 assert.equal(early.status,"open");assert.equal(closed.status,"closed");
 assert.deepEqual(flightBooking(record,STD+60*MIN,STD-30*DAY),closed);
 assert.equal(closed.boarded,null);assert.equal(closed.transported,null);
 assert.equal(bookingTotals(closed).requested,200);
 for(const k of Object.keys(seatsByClass)){assert.ok(closed.booked[k]<=seatsByClass[k]);assert.equal(closed.requested[k],closed.booked[k]+closed.denied[k]);}
 assert.equal(closed.requested.first,0);
});
test("actual OUT freezes boarded manifest; only actual IN counts transported",()=>{
 const at=STD+5*MIN,start=STD-30*DAY;
 const departed={...record,actual:{OUT:at}};
 const b=flightBooking(departed,at,start),landed=flightBooking({...departed,actual:{OUT:at,OFF:at+10*MIN,ON:at+60*MIN}},at+65*MIN,start);
 assert.equal(b.status,"departed");assert.deepEqual(b.boarded,b.booked);assert.equal(b.transported,null);assert.deepEqual(landed,b);
 const arrived=flightBooking({...departed,actual:{OUT:at,OFF:at+10*MIN,ON:at+60*MIN,IN:at+70*MIN}},at+70*MIN,start);
 assert.equal(arrived.status,"completed");assert.deepEqual(arrived.transported,b.boarded);
 assert.equal(flightBooking(departed,at+DAY,at+1).status,"untracked");
 const none=flightBooking({...record,aircraftId:null,demand:{...record.demand,seats:0,seatsByClass:{economy:0,premium:0,business:0,first:0}}},STD,start);
 assert.equal(none.status,"unassigned");assert.equal(bookingTotals(none).booked,0);assert.equal(bookingTotals(none).denied,200);
});
test("booking replay is checkpoint independent and cancellation counts are not repeated",()=>{
 const early=reconcilePassengerBookings(rt(STD-7*DAY));
 const at=STD-2*DAY,later=reconcilePassengerBookings(rt(at),early);
 assert.deepEqual(later,reconcilePassengerBookings(rt(at),{...early,lifecycle:{...early.lifecycle,cursor:STD-3*DAY}}));
 const saved=JSON.parse(JSON.stringify(later));assert.deepEqual(restorePassengerBookings(saved,saved),saved);
 const bad=JSON.parse(JSON.stringify(saved));bad.lifecycle.records[key].booking.booked.economy++;
 assert.throws(()=>restorePassengerBookings(bad,bad),/Invalid passenger booking snapshot/);
 const removed=reconcilePassengerBookings(rt(at,null),later,{edited:true});
 assert.deepEqual(removed.bookingCancellations[key].classes,later.lifecycle.records[key].booking.booked);
 assert.deepEqual(reconcilePassengerBookings(removed,removed,{edited:true}),removed);
 const reduced={...record,demand:{...record.demand,seats:60,seatsByClass:{economy:60,premium:0,business:0,first:0}}};
 const changed=reconcilePassengerBookings(rt(at,reduced),later,{edited:true});
 assert.ok(changed.bookingCancellations[key].classes.economy>0);
 assert.equal(changed.lifecycle.records[key].booking.booked.economy,60);
 assert.deepEqual(reconcilePassengerBookings(changed,changed,{edited:true}),changed);
});
