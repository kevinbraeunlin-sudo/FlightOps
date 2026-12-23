import test from "node:test";
import assert from "node:assert/strict";
import {Worker} from "node:worker_threads";
import {createState} from "../src/clockCore.js";
import {runSimulationJob} from "../src/simulationJobs.js";
test("simulation worker protocol runs the actual module in a separate thread",{timeout:30000},async()=>{
 const url=new URL("../src/simulationWorker.js",import.meta.url).href;
 const w=new Worker('const {parentPort,workerData}=require("node:worker_threads");globalThis.self={postMessage:m=>parentPort.postMessage(m)};const ready=import(workerData);parentPort.on("message",async data=>{await ready;self.onmessage({data});});',{eval:true,workerData:url});
 try{
  const time=Date.UTC(2026,11,7),job={type:"action",state:createState(time),action:{type:"selectAirline",airlineIcao:"DLH"},wall:time};
  const reply=await new Promise((resolve,reject)=>{w.once("message",resolve);w.once("error",reject);w.postMessage({id:1,job,environment:null,delta:null});});
  assert.equal(reply.id,1);assert.equal(reply.ok,true);assert.deepEqual(reply.value,runSimulationJob(job));assert.ok(reply.ms>=0);
 }finally{await w.terminate();}
});

import {encodeCheckpointResponse,decodeCheckpointResponse} from "../src/simulationRecordDelta.js";
test("automatic checkpoint reply omits only exactly unchanged completed records and reconstructs ordered full state",()=>{
 const record=i=>({status:"complete",actual:{OUT:i,IN:i+1},groundPreview:{stage:"On-block",history:Array.from({length:20},(_,n)=>({n,pose:{lat:1,lng:2}}))},arrivalStand:{status:"Occupied"},settlement:{net:i}});
 const records=Object.fromEntries(Array.from({length:1000},(_,i)=>["old:"+i,record(i)]));
 records.active={status:"active",actual:{OUT:1}};records.removed=record(2000);
 const base={revision:50,poeOperations:{lifecycle:{cursor:1000,records}},airlineProfile:{balance:123}};
 const workerBase=structuredClone(base),next=structuredClone(workerBase);next.revision++;next.poeOperations.lifecycle.cursor=2000;
 next.poeOperations.lifecycle.records["old:0"].arrivalStand.status="Released";
 next.poeOperations.lifecycle.records["old:1"].settlement.net=9;
 next.poeOperations.lifecycle.records["old:2"].arrivalService={status:"complete"};
 next.poeOperations.lifecycle.records.active.actual.OFF=2;
 delete next.poeOperations.lifecycle.records.removed;
 next.poeOperations.lifecycle.records.new={status:"planned",actual:{}};
 const before=JSON.stringify(base),job={type:"action",action:{type:"syncDispatcher"},state:workerBase};
 const wire=structuredClone(encodeCheckpointResponse(job,next)),restored=decodeCheckpointResponse(base,wire);
 assert.equal(wire.recordDelta.reused.length,997);assert.equal(Object.keys(wire.value.poeOperations.lifecycle.records).length,5);
 assert.deepEqual(restored,next);assert.deepEqual(Object.keys(restored.poeOperations.lifecycle.records),Object.keys(next.poeOperations.lifecycle.records));
 assert.equal(JSON.stringify(base),before);
 assert.ok(JSON.stringify(wire).length<JSON.stringify(next).length);
 assert.throws(()=>decodeCheckpointResponse({...base,revision:49},wire),/Invalid simulation record delta/);
 const missing=structuredClone(wire);delete missing.value.poeOperations.lifecycle.records.active;
 assert.throws(()=>decodeCheckpointResponse(base,missing),/Invalid simulation record delta/);
 const duplicate=structuredClone(wire);duplicate.recordDelta.keys.push("old:3");
 assert.throws(()=>decodeCheckpointResponse(base,duplicate),/Invalid simulation record delta/);
 assert.deepEqual(encodeCheckpointResponse({...job,action:{type:"settings"}},next),{value:next});
 assert.deepEqual(decodeCheckpointResponse(base,{value:next}),next);
});
test("record delta never reuses incomplete flights or equal JSON with distinct undefined fields",()=>{
 const base={revision:1,poeOperations:{lifecycle:{records:{complete:{status:"complete",actual:{IN:0},extra:undefined},active:{status:"active",actual:{}}}}}};
 const next=structuredClone(base);next.revision=2;delete next.poeOperations.lifecycle.records.complete.extra;
 const job={type:"action",action:{type:"syncDispatcher"},state:base};
 assert.deepEqual(encodeCheckpointResponse(job,next),{value:next});
});
