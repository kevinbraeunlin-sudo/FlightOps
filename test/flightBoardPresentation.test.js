import test from "node:test";
import assert from "node:assert/strict";
import {flightPassengerSummary,boardRotation,flightHasIssue,flightIsActive,datedFlightTime} from "../src/flightBoardPresentation.js";
const day=Date.UTC(2026,11,15),flight={routeId:12,scheduled:day+36000000,aircraftId:1,actual:{},status:"Ground handling",demand:{day,scenarioRequests:213,expectedRequests:200,seats:244},passengers:{requested:178,booked:178,boarded:null,transported:null,denied:0}};
test("AM12 screenshot distinguishes demand, capacity, confirmed reservations and actual boarding",()=>{
 const p=flightPassengerSummary(flight,day);
 assert.deepEqual(p,{demand:213,seats:244,booked:178,boarded:null,transported:null,count:178,label:"Booked",requested:178,denied:0,free:66,load:73});
 assert.equal(flightPassengerSummary({...flight,passengers:{...flight.passengers,boarded:178}},day).label,"On board");
 assert.equal(flightPassengerSummary({...flight,passengers:{...flight.passengers,boarded:178,transported:178}},day).label,"Transported");
 assert.equal(flightPassengerSummary({...flight,demand:{...flight.demand,seats:0}},day).load,null);
 assert.equal(flightPassengerSummary({...flight,passengers:null},day).booked,null);
 assert.equal(flightIsActive(flight),true);
 assert.equal(flightHasIssue({...flight,status:"No aircraft"}),true);
});
test("dated pair is not a confirmed assignment unless both records have the same tail",()=>{
 const a={...flight,number:"12",hubOutboundKey:"12:"+flight.scheduled,hubReturnKey:"13:"+(flight.scheduled+1)};
 const b={routeId:13,scheduled:flight.scheduled+1,number:"13",aircraftId:null,actual:{}};
 const index={byKey:new Map([[a.hubOutboundKey,a],[a.hubReturnKey,b]]),pairs:{outbound:new Map(),returns:new Map()}};
 assert.equal(boardRotation(a,index).status,"Aircraft missing");
 index.byKey.set(a.hubReturnKey,{...b,aircraftId:1});
 assert.equal(boardRotation(a,index).status,"Same aircraft");
 index.byKey.set(a.hubReturnKey,{...b,aircraftId:2});
 assert.equal(boardRotation(a,index).status,"Different aircraft");
});

test("dated return outside forecast and pre-start inbound are distinct",()=>{const a={...flight,hubOutboundKey:"12:"+flight.scheduled,hubReturnKey:"13:"+(flight.scheduled+86400000)},index={byKey:new Map(),pairs:{outbound:new Map(),returns:new Map()},plannedUntil:day+86400000,startedAt:day};assert.equal(boardRotation(a,index).status,"Outside planning horizon");assert.equal(boardRotation(a,index).scheduled,flight.scheduled+86400000);const b={...a,routeId:13,scheduled:flight.scheduled+86400000};assert.equal(boardRotation(b,{...index,startedAt:day+86400000}).status,"Before operations started");});
test("westbound UTC day change can remain the same local date",()=>{const at=Date.UTC(2026,11,17,4);assert.match(datedFlightTime(at,"UTC"),/17\/12\/2026/);assert.match(datedFlightTime(at,"America\/Mexico_City"),/16\/12\/2026.*22:00/);});

import {startupReturnGap} from "../src/hubRotationPairs.js";
test("only an absent pre-start outbound explains an orphan return; valid shortage stays visible",()=>{const r={routeId:13,scheduled:day+22*3600000,aircraftId:null,actual:{},status:"No aircraft"},hyp={outKey:"12:"+(day-86400000),outScheduled:day-86400000,outbound:{configuredAt:day}},records=new Map();assert.equal(startupReturnGap(r,null,hyp,day,records),true);assert.equal(flightHasIssue(r,true),false);assert.equal(startupReturnGap(r,hyp,hyp,day,records),false);assert.equal(startupReturnGap({...r,hubOutboundKey:hyp.outKey},null,hyp,day,records),false);assert.equal(startupReturnGap(r,null,hyp,day,new Map([[hyp.outKey,{}]])),false);assert.equal(flightHasIssue(r,false),true);});
