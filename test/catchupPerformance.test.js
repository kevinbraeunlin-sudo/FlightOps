import test from "node:test";
import assert from "node:assert/strict";
import {capturePerformance,measurePerformance,countPerformance,recordJobPerformance,performanceDiagnostics,setTestPerformanceCapture,takeTestPerformance} from "../src/performanceDiagnostics.js";
test("job measurements aggregate repeated phases and preserve the returned value",()=>{
 const expected={revision:7};
 const result=capturePerformance(()=>{measurePerformance("phase",()=>1);return measurePerformance("phase",()=>expected);});
 assert.equal(result.value,expected);
 assert.deepEqual(Object.keys(result.timings),["phase"]);
 assert.ok(Number.isFinite(result.timings.phase)&&result.timings.phase>=0);
 assert.deepEqual(capturePerformance(()=>42),{value:42,timings:{}});
});
test("nested captures and failures restore the enclosing measurement scope",()=>{
 const failure=Error("failure");
 const result=capturePerformance(()=>{
  assert.throws(()=>capturePerformance(()=>measurePerformance("failed",()=>{throw failure;})),e=>e===failure);
  const inner=capturePerformance(()=>measurePerformance("inner",()=>3));
  assert.equal(inner.value,3);assert.ok(Object.hasOwn(inner.timings,"inner"));
  return measurePerformance("outer",()=>4);
 });
 assert.equal(result.value,4);assert.deepEqual(Object.keys(result.timings),["outer"]);
 assert.equal(measurePerformance("unrecorded",()=>5),5);
 assert.deepEqual(capturePerformance(()=>null).timings,{});
});
test("worker phase totals enter the existing bounded UI and recorder channels",()=>{
 setTestPerformanceCapture(true);
 try{
  recordJobPerformance({"test-worker-phase":4});recordJobPerformance({"test-worker-phase":8,invalid:-1});recordJobPerformance(undefined);
  assert.deepEqual(performanceDiagnostics()["test-worker-phase"],{samples:2,last:8,p95:8,max:8});
  assert.equal(takeTestPerformance()["test-worker-phase"].sum,12);
  assert.equal(performanceDiagnostics().invalid,undefined);
 }finally{setTestPerformanceCapture(false);}
});

test("work counts are separate from milliseconds, aggregate, and do not leak across captures",()=>{
 countPerformance("outside");
 const result=capturePerformance(()=>{
  countPerformance("prepared",2);countPerformance("prepared",2);countPerformance("skipped",8);
  countPerformance("invalid",-1);countPerformance("invalid",.5);
  const inner=capturePerformance(()=>countPerformance("inner",5));
  assert.deepEqual(inner.counts,{inner:5});
  assert.throws(()=>capturePerformance(()=>{countPerformance("failed");throw Error("failed");}),/failed/);
  countPerformance("prepared",1);return 7;
 });
 assert.deepEqual(result,{value:7,timings:{},counts:{prepared:5,skipped:8}});
 assert.deepEqual(capturePerformance(()=>null),{value:null,timings:{}});
});

import {storageClockStamp,storageTransitMs,recordCheckpointStorageTiming,checkpointStorageDiagnostics} from "../src/checkpointStorageTiming.js";
test("checkpoint transit compares monotonic clock stamps, not unrelated now() values",()=>{
 const sent=storageClockStamp(50,1000),received=storageClockStamp(3,1050);
 assert.equal(storageTransitMs(sent,received),3);
 assert.equal(storageTransitMs(received,received),0);
 assert.equal(storageTransitMs(received,sent),undefined);
 assert.equal(storageTransitMs(undefined,received),undefined);
 assert.equal(storageTransitMs(sent,Infinity),undefined);
});
test("storage export pairs cold wait and actual worker execution, retains slowest, and separates local or failed writes",()=>{
 assert.deepEqual(checkpointStorageDiagnostics(),{schema:1,attempts:0,committed:0,last:null,slowest:null});
 setTestPerformanceCapture(true);
 try{
  const cold={expectedRevision:14,committedRevision:15,coldStart:true,mode:"worker",outcome:"committed",readyMs:6800,workerConstructMs:2,startupToReadySignalMs:6790,readySignalTransitMs:9,requestPostMs:3,requestTransitMs:6,workerMs:16,replyTransitMs:9,totalMs:6832};
  recordCheckpointStorageTiming(cold);
  recordCheckpointStorageTiming({expectedRevision:15,committedRevision:16,coldStart:false,mode:"worker",outcome:"committed",readyMs:0,requestPostMs:1,requestTransitMs:2,workerMs:4,replyTransitMs:2,totalMs:9});
  assert.deepEqual(checkpointStorageDiagnostics().slowest,cold);
  assert.equal(checkpointStorageDiagnostics().last.committedRevision,16);
  const local={expectedRevision:16,committedRevision:17,coldStart:true,mode:"local",outcome:"committed",readyMs:20,localMs:8,totalMs:28};
  recordCheckpointStorageTiming(local);
  assert.deepEqual(checkpointStorageDiagnostics().last,local);
  recordCheckpointStorageTiming({expectedRevision:17,coldStart:false,mode:"worker",outcome:"failed",readyMs:0,requestPostMs:1,requestTransitMs:NaN,totalMs:30001});
  const result=checkpointStorageDiagnostics();
  assert.equal(result.attempts,4);assert.equal(result.committed,3);
  assert.equal(result.last.outcome,"failed");assert.equal(result.slowest.totalMs,30001);
  assert.equal(Object.hasOwn(result.last,"workerMs"),false);
  assert.equal(Object.hasOwn(result.last,"committedRevision"),false);
  assert.equal(Object.hasOwn(result.last,"requestTransitMs"),false);
  result.last.totalMs=0;assert.equal(checkpointStorageDiagnostics().last.totalMs,30001);
  const captured=takeTestPerformance();
  assert.equal(captured["storage-worker"].count,2);
  assert.equal(captured["storage-roundtrip"].count,4);
  assert.equal(captured["storage-cold-ready-wait"].count,2);
  assert.equal(captured["storage-local"].count,1);
 }finally{setTestPerformanceCapture(false);}
});
