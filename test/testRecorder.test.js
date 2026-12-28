import test from "node:test";
import assert from "node:assert/strict";
import {newTestRecording,observeTestRecording,testRecordingReport,stopTestRecording,compactTestRecording} from "../src/testRecorder.js";
const start=Date.UTC(2026,11,13),profileKey="DLH:1",meta=(n,extra={})=>({wall:start+n*60000,cursor:start+n*60000,gameAt:start+n*60000,profileKey,...extra});
const view=(n,extra={})=>({active:true,poe:true,at:start+n*60000,flights:[],tails:[],markers:[],gateState:{occupied:[]},...extra});
const fresh=()=>newTestRecording({wall:start,gameAt:start,profileKey,version:"test",engine:"POE"});
test("records phase and persistent observed ground stop, then recovery",()=>{
 const r=fresh(),m={id:1,registration:"D-TEST",modelId:"a320neo",phase:"Holding",lat:48.35,lng:11.78,heading:90,groundSpeedKt:0,towBlockerRegistration:"D-OTHER"};
 for(let n=0;n<=6;n++)observeTestRecording(r,view(n,{markers:[m]}),meta(n));
 assert.equal(r.counts["prolonged-ground-stop"],1);
 assert.equal(r.events.find(e=>e.type==="prolonged-ground-stop").blocker,"D-OTHER");
 observeTestRecording(r,view(7,{markers:[{...m,phase:"Taxi",groundSpeedKt:12,lng:11.781}]}),meta(7));
 assert.equal(r.counts["ground-stop-ended"],1);
});
test("gap does not pretend aircraft was continuously stopped",()=>{
 const r=fresh(),m={id:1,phase:"Holding",lat:1,lng:1,heading:90,groundSpeedKt:0};
 observeTestRecording(r,view(0,{markers:[m]}),meta(0));
 observeTestRecording(r,view(30,{markers:[m]}),meta(30));
 assert.equal(r.gapCount,1);assert.equal(r.counts["prolonged-ground-stop"],undefined);
 const restored=JSON.parse(compactTestRecording(r));assert.equal(restored.active,true);
 stopTestRecording(restored,start+31*60000);assert.equal(restored.active,false);
});
test("POE actual times, mapped runway identities, duplicate stands and report survive serialization",()=>{
 const r=fresh(),f={routeId:1,number:"100",scheduled:start,departure:start,arrival:start+60000,aircraftId:1,origin:{icao:"EDDM"},destination:{icao:"EDDS"},reason:"",status:"Arrived",actual:{OUT:start,OFF:start+1000,ON:start+50000,IN:start+60000},groundPreview:{tower:{plan:{ident:"26R"}},landing:{plan:{ident:"25"}}}};
 observeTestRecording(r,view(1,{flights:[f],gateState:{occupied:[{airportId:1,aircraftId:1,stand:{id:"a"}},{airportId:1,aircraftId:2,stand:{id:"a"}}]}}),meta(1));
 const q=testRecordingReport(JSON.parse(compactTestRecording(r)));assert.equal(q.summary.statusCounts.Arrived,1);assert.deepEqual(q.flights[0].actual,f.actual);assert.equal(q.flights[0].departureRunway,"26R");assert.equal(q.flights[0].arrivalRunway,"25");assert.equal(q.counts["duplicate-stand-observation"],1);assert.equal(q.format,"flightops-gameplay-report");
});
test("legacy preview cannot start or produce new gameplay observations",()=>{
 assert.throws(()=>newTestRecording({wall:start,gameAt:start,profileKey,engine:"legacy"}),/live POE/);
 const r=fresh();assert.equal(observeTestRecording(r,view(0,{poe:false}),meta(0)),false);assert.equal(r.samples.length,0);
 r.engine="legacy";assert.ok(observeTestRecording(r,view(0),meta(0)));assert.equal(r.active,false);
});
test("60-minute recording uses real elapsed time, not simulated time, and survives reload",()=>{
 const r=newTestRecording({wall:start,gameAt:start,profileKey,version:"test",engine:"POE",durationMinutes:60});
 assert.equal(r.deadlineWall,start+3600000);
 assert.ok(observeTestRecording(r,view(120),meta(120,{wall:start+1000,revision:1})));assert.equal(r.active,true);
 const restored=JSON.parse(compactTestRecording(r));
 assert.ok(observeTestRecording(restored,null,meta(120,{wall:start+3600000,revision:1})));
 assert.equal(restored.active,false);assert.equal(restored.events.at(-1).reason,"duration reached");
 assert.equal(restored.samples.length,1);
});
test("manual session records a new committed revision even within 15 seconds, including parked and active map poses",()=>{
 const r=fresh(),parked={id:1,registration:"XA-TST",modelId:"777-300er",airportId:4731,parked:true,phase:"Parked",lat:19.43,lng:-99.07,heading:90,groundSpeedKt:0};
 assert.ok(observeTestRecording(r,view(0,{markers:[parked]}),meta(0,{revision:1,source:"admitted-native-v1"})));
 assert.equal(observeTestRecording(r,view(0,{markers:[parked]}),meta(0,{wall:start+1000,revision:1})),false);
 const active={...parked,parked:false,phase:"Taxi-out",controller:"Ground",groundSpeedKt:10};
 assert.ok(observeTestRecording(r,view(0,{markers:[active]}),meta(0,{wall:start+2000,revision:2,simulation:{mode:"worker"}})));
 assert.equal(r.samples[0].positions[0].parked,true);assert.equal(r.samples[1].positions[0].controller,"Ground");assert.equal(r.samples[1].revision,2);assert.equal(r.samples[1].simulation.mode,"worker");
 stopTestRecording(r,start+3000);assert.equal(r.active,false);assert.equal(r.deadlineWall,null);
});

import {recordPerformance,setTestPerformanceCapture,takeTestPerformance} from "../src/performanceDiagnostics.js";
import {mergeTestPerformance} from "../src/testRecorder.js";
test("short lag spikes survive rolling performance window and recording flushes",()=>{
 const r=fresh();setTestPerformanceCapture(true);
 recordPerformance("frame-gap",310);
 for(let i=0;i<200;i++)recordPerformance("frame-gap",16);
 mergeTestPerformance(r,takeTestPerformance());
 recordPerformance("frame-gap",120);mergeTestPerformance(r,takeTestPerformance());
 setTestPerformanceCapture(false);
 const p=testRecordingReport(r).perfExact["frame-gap"];assert.equal(p.count,202);assert.equal(p.max,310);assert.equal(p.over100,2);assert.equal(p.over250,1);
});
