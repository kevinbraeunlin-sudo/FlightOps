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
