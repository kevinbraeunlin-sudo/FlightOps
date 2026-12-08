import test from "node:test";import assert from "node:assert/strict";
import {physicalRunway,runwayConflict,flightRunwayWindows,createRunwayPlanner,RUNWAY_BUFFER_MS} from "../src/runwayReservations.js";
import {buildGroundPlan} from "../src/groundMovement.js";
const a={id:1,elevationFt:0},b={id:2,elevationFt:0};
const p=(lat,lng)=>({lat,lng}),rw={ident:"09",threshold:p(0,0),opposite:p(0,.04)},arr={...rw,ident:"27",threshold:rw.opposite,opposite:rw.threshold};
const base=1000000,perf={durationMs:600000,segments:[{phase:"Takeoff",start:0,end:40},{phase:"Final",stage:"Stabilized final",start:490,end:560},{phase:"Landing",start:560,end:600}]};
const f={aircraftId:1,origin:a,destination:b,departure:base,arrival:base+perf.durationMs,runwayPlan:{departure:rw,arrival:arr},motionProfile:{modelId:"a320neo"}};
test("reciprocal ends share a physical runway, parallel runways remain separate",()=>{
 assert.equal(physicalRunway("08L"),physicalRunway("26R"));assert.notEqual(physicalRunway("08L"),physicalRunway("08R"));assert.equal(physicalRunway("18"),"18/36");assert.equal(physicalRunway("36"),"18/36");assert.equal(physicalRunway("bad"),null);
 const w={airportId:1,resources:["08L/26R"],start:0,end:100};
 assert.ok(runwayConflict([w],[{...w,start:50,end:120}]));assert.equal(runwayConflict([w],[{...w,start:100,end:120}]),null);assert.equal(runwayConflict([w],[{...w,airportId:2}]),null);assert.equal(runwayConflict([w],[{...w,resources:["08R/26L"]}]),null);
});
test("flight phase reservations use simulated takeoff, final and landing event times",()=>{
 const w=flightRunwayWindows(f,{},perf),take=w.find(x=>x.kind==="Takeoff"),land=w.find(x=>x.kind==="Arrival");
 assert.equal(take.start,base);assert.equal(take.end,base+40000+RUNWAY_BUFFER_MS);assert.equal(land.start,base+490000);assert.equal(land.end,base+610000);assert.equal(land.airportId,2);
});
test("mapped crossing reserves intersecting physical runway, ground timing includes line-up",()=>{
 const points=[p(-.005,0),p(0,0),p(0,.001)],modelId="a320neo",version=4,departure={mode:"rollout"},speedKt=25;
 const durationMs=buildGroundPlan(points,speedKt,version,modelId,departure).durationMs;
 const g={points,modelId,version,departure,speedKt,durationMs,taxiRoute:{edges:["1:2","2:3"]}};
 const ground={1:{features:[{kind:"runway",ref:"09/27",nodeIds:[2,8],geometry:[{lat:0,lon:0},{lat:0,lon:.04}]},{kind:"runway",ref:"18/36",nodeIds:[2,9],geometry:[{lat:-.02,lon:0},{lat:.02,lon:0}]}]}};
 const windows=flightRunwayWindows({...f,groundDeparture:g},ground,perf),cross=windows.find(x=>x.kind==="Crossing"),lineup=windows.find(x=>x.kind==="Line-up"),take=windows.find(x=>x.kind==="Takeoff");
 assert.ok(cross&&lineup);assert.ok(cross.resources.includes("09/27"));assert.ok(lineup.end<=base+durationMs);assert.equal(take.start,base+durationMs);assert.ok(runwayConflict([cross],[{...cross,resources:["18/36"]}]));
});

test("runway occupancy begins near actual entry rather than at start of long approach primitive",()=>{const points=[p(-.006,0),p(0,0),p(0,.001)],modelId="a320neo",version=4,departure={mode:"rollout"},speedKt=25;const durationMs=buildGroundPlan(points,speedKt,version,modelId,departure).durationMs;const g={points,modelId,version,departure,speedKt,durationMs,taxiRoute:{edges:["1:2"]}};const pack={1:{features:[{kind:"runway",ref:"09/27",nodeIds:[2,8],geometry:[{lat:0,lon:0},{lat:0,lon:.04}]}]}};const w=flightRunwayWindows({...f,groundDeparture:g},pack,perf).find(w=>w.kind==="Line-up");assert.ok(w.start>base+30000);assert.ok(w.end<=base+durationMs);});
