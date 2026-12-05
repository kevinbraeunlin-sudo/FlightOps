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
