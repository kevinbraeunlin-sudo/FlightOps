import test from "node:test";
import assert from "node:assert/strict";
import {startDispatch,advanceDispatch,dispatchView,dispatchForecast,validateDispatch,positionOnFlight,departuresBetween,metersPerPixel} from "../src/dispatcher.js";
const time=Date.UTC(2026,11,7,6),min=60000;
const airport=(id,lng)=>({id,ident:"A"+id,name:"Airport "+id,icao:"",iata:"",lat:48,lng,zone:"UTC"});
const a=airport(1,10),b=airport(2,15);
const route=(id,origin,destination,departure,extra={})=>({id,origin,destination,flightNumber:String(id),departure,days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,...extra});
const fleet=[{id:1,modelId:"a318-100",location:a,acquiredAt:time,registration:"D-TEST"}];
const profile={airlineIcao:"DLH",fleet,routes:[route(1,a,b,"07:00"),route(2,b,a,"08:30",{returnOfId:1}),route(3,a,b,"07:15")]};
test("dispatch avoids duplicate assignment and honors turnarounds",()=>{const d=advanceDispatch(profile,startDispatch(profile,time),time+180*min);assert.equal(d.flights.length,3);assert.equal(d.flights[0].aircraftId,1);assert.equal(d.flights[1].aircraftId,null);assert.equal(d.flights[2].aircraftId,1);assert.equal(d.flights[2].departure,Date.UTC(2026,11,7,9));assert.equal(d.tails[0].location.id,a.id);assert.deepEqual(validateDispatch(d,fleet),d);});
test("checkpoint replay matches single pass and never rewinds",()=>{const start=startDispatch(profile,time),mid=advanceDispatch(profile,start,time+90*min),end=advanceDispatch(profile,mid,time+240*min);assert.deepEqual(end,advanceDispatch(profile,start,time+240*min));assert.equal(advanceDispatch(profile,end,time),end);});
test("clock and great-circle movement",()=>{const d=startDispatch(profile,time),v=dispatchView({...profile,dispatch:d},time+90*min);assert.equal(v.tails[0].status,"En route");assert.equal(v.markers.length,1);assert.ok(v.markers[0].lng>10&&v.markers[0].lng<15);assert.ok(v.markers[0].heading>70&&v.markers[0].heading<110);assert.equal(dispatchView({...profile,dispatch:d},time+135*min).tails[0].status,"Turnaround");assert.equal(metersPerPixel(0,2),metersPerPixel(0,1)/2);});
test("local weekdays, disabled flights and no past departures",()=>{assert.equal(departuresBetween([route(1,a,b,"07:00",{enabled:false})],time,time+86400000).length,0);assert.equal(departuresBetween([route(1,a,b,"07:00",{days:[1]})],time,time+86400000).length,0);assert.equal(departuresBetween(profile.routes,time+60*min,time+75*min).length,1);});

test("forecast is read-only and respects assigned tail location",()=>{const checkpoint=advanceDispatch(profile,startDispatch(profile,time),time+min);const snapshot=JSON.stringify(checkpoint);const forecast=dispatchForecast({...profile,dispatch:checkpoint},checkpoint,time+min);assert.equal(forecast[0].aircraftId,1);assert.equal(forecast[1].aircraftId,null);assert.equal(JSON.stringify(checkpoint),snapshot);});
test("minute checkpoint animates without falsely reporting catch-up",()=>{const p={...profile,dispatch:startDispatch(profile,time)},checkpoint=advanceDispatch(p,p.dispatch,time+90*min);const v=dispatchView(p,time+90*min+1000,checkpoint);assert.equal(v.catchingUp,false);assert.equal(v.at,time+90*min+1000);assert.equal(v.markers.length,1);});
