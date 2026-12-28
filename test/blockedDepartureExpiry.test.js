import test from "node:test";
import assert from "node:assert/strict";
import {expireBlockedDepartureDuties} from "../src/blockedDepartureExpiry.js";
import {blockedDepartureExpired,departurePlanWakeAt} from "../src/departurePlanRetry.js";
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
