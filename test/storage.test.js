import test from "node:test";
import assert from "node:assert/strict";
import {createState,transition,gameTime} from "../src/clock.js";
import {makeExport,readExport,validateState} from "../src/storage.js";
const t=Date.UTC(2026,10,30,16),hour=3600000;
test("full backup retains event log and paused clock",()=>{let s=transition(createState(t),{type:"developer"},t);s=transition(s,{type:"advance",minutes:60},t);const r=readExport(JSON.parse(JSON.stringify(makeExport(s,t))),t+hour,10);assert.equal(r.revision,11);assert.equal(r.logs.length,3);assert.equal(gameTime(r,t+2*hour),t+hour);});
test("running clock catches up after closing and reopening",()=>{let s=transition(createState(t),{type:"developer"},t);s=transition(s,{type:"resume"},t);const r=readExport(makeExport(s,t),t+11*hour,2);assert.equal(gameTime(r,t+11*hour),t+11*hour);});
test("invalid backups are rejected",()=>{assert.throws(()=>readExport({},t,0));assert.throws(()=>validateState({...createState(t),logs:[{}]}));assert.throws(()=>validateState({...createState(t),airportZone:"Invalid/Zone"}));});

import {runSaveTransaction,PRIMARY_SAVE_KEY,UNDO_SAVE_KEY} from "../src/saveTransaction.js";
// Minimal asynchronous transaction fixture: pending writes are private until
// completion; an aborted transaction publishes neither key.
function fakeSaveStore(entries){
 let disk=new Map(entries),reads=[],writes=[];
 function begin({failKey=null}={}){
  const working=new Map(disk),tx={error:null},queue=[];let aborted=false,scheduled=false;
  function enqueue(fn){queue.push(fn);if(!scheduled){scheduled=true;queueMicrotask(run);}}
  function run(){
   if(aborted)return;
   if(queue.length){queue.shift()();queueMicrotask(run);return;}
   disk=working;tx.oncomplete?.();
  }
  const store={get(key){reads.push(key);const r={};enqueue(()=>{r.result=structuredClone(working.get(key));r.onsuccess?.();});return r;},
   put(value,key){writes.push(key);enqueue(()=>{if(key===failKey){tx.error=Error("simulated write failure");tx.abort();return;}working.set(key,structuredClone(value));});}};
  tx.objectStore=()=>store;
  tx.abort=()=>{if(aborted)return;aborted=true;queueMicrotask(()=>tx.onabort?.());};
  return tx;
 }
 return {begin,read:key=>structuredClone(disk.get(key)),reads,writes,reset(){reads.length=0;writes.length=0;}};
}
test("checkpoint migration separates undo atomically, subsequent automatic saves only touch primary",async()=>{
 const initial={schema:1,state:{revision:7},history:[{revision:6},{revision:5}]},db=fakeSaveStore([[PRIMARY_SAVE_KEY,initial]]);
 const sync=current=>({...current,state:{revision:current.state.revision+1}});
 const run=(fn,needsHistory,opts)=>runSaveTransaction(db.begin(opts),"saves",fn,()=>initial,{needsHistory});
 await assert.rejects(run(sync,false,{failKey:PRIMARY_SAVE_KEY}),/simulated write failure/);
 assert.deepEqual(db.read(PRIMARY_SAVE_KEY),initial);assert.equal(db.read(UNDO_SAVE_KEY),undefined);
 db.reset();
 assert.deepEqual(await run(sync,false),{revision:8});
 assert.deepEqual(db.read(UNDO_SAVE_KEY),initial.history);
 assert.deepEqual(db.read(PRIMARY_SAVE_KEY),{schema:1,state:{revision:8},historySeparated:true});
 db.reset();
 for(let i=0;i<10;i++)await run(sync,false);
 assert.deepEqual(db.reads,Array(10).fill(PRIMARY_SAVE_KEY));
 assert.deepEqual(db.writes,Array(10).fill(PRIMARY_SAVE_KEY));
 assert.deepEqual(db.read(UNDO_SAVE_KEY),initial.history);
 db.reset();
 await run(current=>current,false);assert.deepEqual(db.writes,[]);
 await assert.rejects(run(current=>{throw Error("Save changed in another tab");},false),/Save changed/);
 assert.equal(db.read(PRIMARY_SAVE_KEY).state.revision,18);
 await run(current=>({...current,state:{revision:19},history:[current.state,...current.history]}),true);
 assert.deepEqual(db.read(UNDO_SAVE_KEY),[{revision:18},{revision:6},{revision:5}]);
 await run(current=>({...current,state:{...current.history[0],revision:20},history:[current.state,...current.history]}),true);
 assert.equal(db.read(PRIMARY_SAVE_KEY).state.revision,20);
 assert.equal(db.read(UNDO_SAVE_KEY)[0].revision,19);
});
test("new saves initialize both keys, missing separated undo is not silently discarded",async()=>{
 const initial={schema:1,state:{revision:0},history:[]},fresh=fakeSaveStore([]);
 await runSaveTransaction(fresh.begin(),"saves",c=>c,()=>initial,{needsHistory:false});
 assert.deepEqual(fresh.read(UNDO_SAVE_KEY),[]);
 const broken=fakeSaveStore([[PRIMARY_SAVE_KEY,{schema:1,state:{revision:1},historySeparated:true}]]);
 await assert.rejects(runSaveTransaction(broken.begin(),"saves",c=>c,()=>initial),/Invalid local undo history/);
 assert.deepEqual(broken.writes,[]);
});

import {commitAutomaticCheckpoint,checkpointStorageMode} from "../src/checkpointStorageClient.js";
import {checkpointStorageDiagnostics,storageClockStamp} from "../src/checkpointStorageTiming.js";
// Transport-only invariant: no simulated flights or claims about IndexedDB.
// Actual durable commits are exercised by the existing player browser run.
test("automatic storage timing observes the existing worker reply and never retries a submitted rejection",async()=>{
 const original=globalThis.Worker,posts=[],instances=[];
 class TransportWorker{
  constructor(){instances.push(this);queueMicrotask(()=>this.onmessage({data:{ready:true,supported:true,readySent:storageClockStamp()}}));}
  postMessage(message){
   posts.push(message);
   queueMicrotask(()=>{
    const received=storageClockStamp();
    const data=posts.length===1?{id:message.id,ok:true,state:message.state,ms:0,received,replyStarted:storageClockStamp()}:{id:message.id,ok:false,error:"Save changed in another tab"};
    this.onmessage({data});
   });
  }
  terminate(){}
 }
 globalThis.Worker=TransportWorker;
 try{
  const state={...createState(t),revision:8};
  assert.equal(await commitAutomaticCheckpoint(state,7),state);
  const success=checkpointStorageDiagnostics().last;
  assert.equal(success.expectedRevision,7);assert.equal(success.committedRevision,8);
  assert.equal(success.coldStart,true);assert.equal(success.mode,"worker");
  assert.equal(success.outcome,"committed");assert.ok(Number.isFinite(success.readyMs));
  assert.ok(Number.isFinite(success.workerConstructMs));assert.equal(success.workerMs,0);
  assert.ok(Number.isFinite(success.requestPostMs));assert.ok(success.totalMs>=success.workerMs);
  await assert.rejects(commitAutomaticCheckpoint({...state,revision:9},8),/Save changed in another tab/);
  const failure=checkpointStorageDiagnostics().last;
  assert.equal(failure.outcome,"failed");assert.equal(failure.expectedRevision,8);
  assert.equal(failure.coldStart,false);assert.equal(failure.mode,"worker");
  assert.equal(failure.committedRevision,undefined);assert.equal(failure.workerMs,undefined);
  assert.equal(checkpointStorageMode(),"worker");
  assert.equal(instances.length,1);assert.deepEqual(posts.map(p=>[p.type,p.revision]),[["commit",7],["commit",8]]);
 }finally{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original;}
});
