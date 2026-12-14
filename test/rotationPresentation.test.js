import test from "node:test";
import assert from "node:assert/strict";
import {rotationPresentation} from "../src/rotationPresentation.js";
import {previewDirectionalFares} from "../src/routeOverview.js";
import {setDirectionFares} from "../src/routeFareEdits.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
const at=Date.UTC(2026,11,14,0),H=3600000;
const a={id:1,iata:"MUC",lat:48.35,lng:11.78,zone:"Europe/Berlin"},b={id:2,iata:"HAM",lat:53.63,lng:9.99,zone:"Europe/Berlin"};
const m=getAircraft("a320neo"),tail={id:1,modelId:m.id,registration:"D-TEST",cabin:defaultCabin(m)};
const out={id:1,origin:a,destination:b,flightNumber:"100",enabled:true,timeBasis:"utc",departure:"23:00",days:[0,2,4],modelIds:[m.id],blockMinutes:90};
const back={...out,id:2,returnOfId:1,origin:b,destination:a,flightNumber:"101",departure:"03:00",days:[1,3,5]};
const extra={...out,id:3,flightNumber:"102",departure:"09:00"};
const p={airlineIcao:"DLH",createdAt:at,reputation:70,settings:{dynamicDemand:true},homebase:a,blockHistory:[],fleet:[tail],routes:[out,back,extra]};
test("linked return follows outbound across UTC midnight; never uses unrelated earlier return",()=>{
 const view=rotationPresentation(p,[out,back],at);
 assert.equal(view.linked,true);assert.equal(view.issue,null);assert.equal(view.entries[0].next.departure,at+23*H);assert.equal(view.entries[1].next.departure,at+27*H);
 assert.equal(view.turnaround.planned,150);assert.equal(view.weeklyLegs,6);
 assert.equal(view.entries[0].assignment.tail,null);
 const record={routeId:1,originId:1,destinationId:2,scheduled:at+23*H,aircraftId:1};
 assert.equal(rotationPresentation(p,[out,back],at,{lifecycle:{records:{r:record}}}).entries[0].assignment.tail.registration,"D-TEST");
 assert.equal(rotationPresentation(p,[out,back],at,{lifecycle:{records:{r:{...record,scheduled:at+H}}}}).entries[0].assignment.tail,null);
});
test("inactive and invalid returns remain explicit; standalone leg never creates turnaround",()=>{
 assert.equal(rotationPresentation(p,[out],at).turnaround,null);
 const invalid=rotationPresentation(p,[out,{...back,departure:"00:31"}],at);
 assert.ok(invalid.issue);assert.equal(invalid.entries[1].next,null);
 assert.equal(rotationPresentation(p,[out,{...back,enabled:false}],at).status,"Partly active");
});
test("per-schedule forecast shares market and edits only selected flight",()=>{
 const total=previewDirectionalFares(p,a,b,at,null,null),first=previewDirectionalFares(p,a,b,at,null,null,1),second=previewDirectionalFares(p,a,b,at,null,null,3);
 assert.equal(first.departures,3);assert.equal(second.departures,3);assert.equal(first.capacity+second.capacity,total.capacity);
 assert.ok(first.total+second.total<total.total); // route also includes no-service days
 const expensive=previewDirectionalFares(p,a,b,at,null,{economy:500},1);
 assert.equal(expensive.total,first.total);assert.equal(expensive.marketTotal,first.marketTotal);assert.deepEqual(expensive.market,first.market);assert.deepEqual(expensive.allocatedMarket,first.allocatedMarket);assert.equal(expensive.capacity,first.capacity);assert.ok(expensive.airlineDemand<first.airlineDemand);assert.ok(expensive.bookings<=first.bookings);
 const q=setDirectionFares(p,{scope:"schedule",scheduleId:1,originId:1,destinationId:2,routeIds:[1],fares:{economy:55},confirmed:true});
 assert.equal(q.routes[0].fares.economy,55);assert.strictEqual(q.routes[1],back);assert.strictEqual(q.routes[2],extra);
 assert.throws(()=>setDirectionFares(p,{scope:"schedule",scheduleId:2,originId:1,destinationId:2,routeIds:[2],fares:{economy:55},confirmed:true}),/Schedules changed/);
});
