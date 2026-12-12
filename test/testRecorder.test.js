import test from "node:test";
import assert from "node:assert/strict";
import {newTestRecording,observeTestRecording,testRecordingReport,stopTestRecording,compactTestRecording} from "../src/testRecorder.js";
const start=Date.UTC(2026,11,13),profileKey="DLH:1",meta=(n,extra={})=>({wall:start+n*60000,cursor:start+n*60000,gameAt:start+n*60000,profileKey,...extra});
const view=(n,extra={})=>({active:true,at:start+n*60000,flights:[],tails:[],markers:[],gateState:{occupied:[]},...extra});
const fresh=()=>newTestRecording({wall:start,gameAt:start,profileKey,version:"test",engine:"legacy"});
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
test("legacy status and POE actual times are distinct; duplicate stands and report survive serialization",()=>{
 const r=fresh(),f={routeId:1,number:"100",scheduled:start,departure:start,arrival:start+60000,aircraftId:1,origin:{icao:"EDDM"},destination:{icao:"EDDS"},reason:""};
 observeTestRecording(r,view(0,{flights:[f],gateState:{occupied:[{airportId:1,aircraftId:1,stand:{id:"a"}},{airportId:1,aircraftId:2,stand:{id:"a"}}]}}),meta(0));
 observeTestRecording(r,view(1,{flights:[f]}),meta(1));
 const q=testRecordingReport(JSON.parse(compactTestRecording(r)));assert.equal(q.summary.statusCounts.Arrived,1);assert.equal(q.flights[0].actual,null);assert.equal(q.counts["duplicate-stand-observation"],1);
 const p=fresh();observeTestRecording(p,view(1,{poe:true,flights:[{...f,status:"Arrived",actual:{OUT:start,OFF:start+1000,ON:start+50000,IN:start+60000}}]}),meta(1));assert.equal(testRecordingReport(p).flights[0].actual.OFF,start+1000);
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
