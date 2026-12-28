import test from "node:test";
import assert from "node:assert/strict";
import {expireBlockedDepartureDuties} from "../src/blockedDepartureExpiry.js";
import {blockedDepartureExpired,blockedDepartureDeadline,departurePlanWakeAt} from "../src/departurePlanRetry.js";
import {flightKey,DAY} from "../src/dispatchConstants.js";
// Dated service and actual MMMX Gate 67 stop from the public-geometry replay.
// These are policy/transition tests, not aircraft movement or airport acceptance.
const scheduled=Date.UTC(2026,11,17,10,15),stand={id:"way/514065005",label:"67",position:{lat:19.4229358,lng:-99.0804453},heading:185.90802790479543};
const duty=(routeId,at,originId,destinationId)=>({routeId,scheduled:at,originId,destinationId,aircraftId:1,number:String(routeId)});
const prior=duty(2,scheduled-DAY,2218,4731),out=duty(1,scheduled,4731,2218),ret=duty(2,scheduled+12*3600000,2218,4731),future=duty(1,scheduled+2*DAY,4731,2218);
const [a,b,c,d]=[prior,out,ret,future].map(flightKey);
function state(at=scheduled+DAY){
 const records={[a]:{...prior,actual:{OUT:scheduled-DAY,OFF:scheduled-DAY+60000,ON:scheduled-DAY+3600000,IN:scheduled-DAY+3660000},status:"complete",nextFlightKey:b,arrivalStand:{status:"Occupied",stand}},[b]:{...out,actual:{},status:"ready",groundPreview:{stage:"Blocked",reason:"No valid mapped pushback or forward exit",stand,pose:{...stand.position,heading:stand.heading,groundSpeedKt:0,airborne:false}},turnaround:{previousFlightKey:a}},[c]:{...ret,actual:{},status:"planned",plannedPredecessorKey:b},[d]:{...future,actual:{},status:"planned",plannedPredecessorKey:c}};
 return {version:1,turnaroundMode:"actual-on-block-v1",cursor:at,parkedStands:{1:stand},queue:[],records,tails:[{id:1,airportId:4731,phase:"Ready for departure",phaseAt:scheduled,flightKey:b,readyAt:scheduled,nextIndex:1,duties:[prior,out,ret,future],tasks:[{id:"checks",status:"complete"}]}]};
}
test("a stopped dated Gate67 failure expires after 24h, keeps actual history and frees the future rotation",()=>{
 const s=state(),before=JSON.stringify(s),n=expireBlockedDepartureDuties(s);
 assert.notEqual(n,s);assert.equal(JSON.stringify(s),before);
 assert.equal(n.records[b].status,"cancelled");assert.equal(n.records[b].cancelledAt,s.cursor);assert.equal(n.records[b].cancelledAircraftId,1);
 assert.equal(n.records[c].status,"cancelled");assert.equal(n.records[d].status,"unassigned");
 assert.equal(n.records[d].aircraftId,null);assert.equal(n.records[d].scheduled,future.scheduled);assert.equal(n.records[d].plannedPredecessorKey,undefined);
 assert.deepEqual(n.records[a].actual,s.records[a].actual);assert.equal(n.records[a].arrivalStand.status,"Occupied");assert.equal(n.records[a].nextFlightKey,undefined);
 assert.equal(n.tails[0].airportId,4731);assert.equal(n.tails[0].phase,"Parked");assert.deepEqual(n.tails[0].duties,[prior]);assert.equal(n.tails[0].nextIndex,1);assert.equal(n.tails[0].flightKey,null);
 assert.equal(n.parkedStands,s.parkedStands);assert.equal(expireBlockedDepartureDuties(n),n);
});
test("no expiry before deadline or after physical departure, tow, or inconsistent duty chain",()=>{
 const early=state(scheduled+DAY-1);assert.equal(expireBlockedDepartureDuties(early),early);
 for(const edit of [s=>s.records[b].actual.OUT=scheduled,s=>s.records[b].groundPreview.pose.groundSpeedKt=2,s=>s.records[b].groundPreview.motion={},s=>s.groundTows={1:{}},s=>s.records[c].actual.OUT=scheduled+12*3600000,s=>s.tails[0].airportId=2218,s=>s.queue.push({tailId:1})]){
  const s=state();edit(s);assert.equal(expireBlockedDepartureDuties(s),s);
 }
});
test("the normal idle scheduler wakes at the deadline and does not retry the expired flight",()=>{
 const s=state(scheduled+DAY-30000),t=s.tails[0],r=s.records[b];r.groundPreview.departureRetryAt=scheduled+DAY+600000;
 assert.equal(departurePlanWakeAt(t,r,stand,s.cursor,1000,true),scheduled+DAY);
 assert.equal(blockedDepartureExpired(t,r,stand,scheduled+DAY),true);
 assert.equal(departurePlanWakeAt(t,r,stand,scheduled+DAY,1000,true),null);
 assert.equal(departurePlanWakeAt(t,r,stand,scheduled+DAY,1000,false),scheduled+DAY+600000);
});

import {recoverExpiredDepartures} from "../src/poeOperations.js";
import {defaultGroundProfile} from "../src/groundTiming.js";
import {aircraftSeatCapacity,validateFlightDemand} from "../src/passengerDemand.js";
import {reconcilePassengerBookings,restorePassengerBookings,bookingTotals} from "../src/passengerBookings.js";
import {restoreLifecycle} from "../src/progressiveLifecycle.js";
const mexico={id:4731,icao:"MMMX",iata:"MEX",ident:"MMMX",name:"Mexico City",lat:19.435822,lng:-99.07033,elevationFt:7316,type:"large_airport",zone:"America/Mexico_City",country:"MX"};
const munich={id:2218,icao:"EDDM",iata:"MUC",ident:"EDDM",name:"Munich",lat:48.353802,lng:11.7861,elevationFt:1487,type:"large_airport",zone:"Europe/Berlin",country:"DE"};
const dailyRoute={id:1,origin:mexico,destination:munich,originAirportId:4731,destinationAirportId:2218,modelIds:["787-9"],days:[0,1,2,3,4,5,6],departure:"10:15",timeBasis:"utc",enabled:true,configuredAt:scheduled-DAY*2,flightNumber:"1",blockMinutes:720,operationsMode:"point"};
test("daily timetable gets the next dated service, not another attempt of yesterday's service",()=>{
 const deadline=scheduled+22*3600000;
 assert.equal(blockedDepartureDeadline(out,dailyRoute),deadline);
 const s=state(deadline),t=s.tails[0],r=s.records[b];
 const tomorrow=duty(1,scheduled+DAY,4731,2218),k=flightKey(tomorrow);
 delete s.records[d];s.records[k]={...tomorrow,actual:{},status:"planned",plannedPredecessorKey:c};
 t.duties[3]=tomorrow;t.modelId="787-9";t.profile=defaultGroundProfile("787-9");t.onBlockAt=s.records[a].actual.IN;
 r.groundPreview.departureRetryAt=deadline+600000;
 assert.equal(departurePlanWakeAt(t,r,stand,deadline-1000,1000,true,dailyRoute),deadline);
 const a787={id:1,modelId:"787-9",acquiredAt:scheduled-2*DAY,location:mexico},seatsByClass=aircraftSeatCapacity(a787),seats=Object.values(seatsByClass).reduce((x,y)=>x+y,0);
 for(const x of Object.values(s.records))x.demand={version:1,day:Math.floor(x.scheduled/DAY)*DAY,expectedRequests:300,scenarioRequests:300,seatsByClass,seats,potentialServed:Math.min(300,seats),potentialUnserved:Math.max(0,300-seats)};
 const profile={homebase:mexico,operationsMode:"point",routes:[dailyRoute],fleet:[a787],groundProfiles:[],blockHistory:[]};
 const initial=reconcilePassengerBookings({demandVersion:1,scenario:{profile,from:scheduled-2*DAY,to:scheduled+2*DAY,mappedAirports:[mexico,munich]},lifecycle:s});
 const recovered=recoverExpiredDepartures(initial),next=reconcilePassengerBookings(recovered,initial,{edited:true});
 assert.equal(next.lifecycle.records[b].status,"cancelled");
 assert.equal(next.lifecycle.records[k].aircraftId,1);
 assert.equal(next.lifecycle.tails[0].flightKey,k);
 assert.equal(next.lifecycle.tails[0].airportId,4731);
 assert.equal(next.lifecycle.records[b].demand.seats,0);
 assert.equal(bookingTotals(next.lifecycle.records[b].booking).booked,0);
 assert.deepEqual(next.bookingCancellations[b].classes,initial.lifecycle.records[b].booking.booked);
 assert.deepEqual(next.lifecycle.parkedStands,s.parkedStands);
 for(const record of Object.values(next.lifecycle.records))validateFlightDemand(record.demand,record);
 const saved=JSON.parse(JSON.stringify(next));assert.deepEqual(restoreLifecycle(saved.lifecycle),saved.lifecycle);
 assert.deepEqual(restorePassengerBookings(saved,saved),saved);
 assert.equal(recoverExpiredDepartures(next),next);
});
