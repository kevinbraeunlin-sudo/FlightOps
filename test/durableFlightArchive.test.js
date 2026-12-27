import test from "node:test";
import assert from "node:assert/strict";
import {FLIGHT_ARCHIVE_KEY,hydrateStoredFlightArchive,splitStoredFlightArchive} from "../src/durableFlightArchive.js";
import {runSaveTransaction,PRIMARY_SAVE_KEY,UNDO_SAVE_KEY} from "../src/saveTransaction.js";
import {archiveChunkKey,assembleArchive,hydrateArchiveLayout} from "../src/chunkedFlightArchive.js";
import {DAY} from "../src/dispatchConstants.js";
const row=i=>({routeId:i,scheduled:i*1000,aircraftId:1,status:"complete",actual:{OUT:i*1000,OFF:i*1000+100,ON:i*1000+200,IN:i*1000+300},arrivalStand:{status:"Released"},groundPreview:{stage:"On-block",motion:{complete:true},history:[{i}]},booking:{transported:{economy:120}},settlement:{net:i*100}});
const fixture=()=>({revision:7,poeOperations:{lifecycle:{cursor:3*DAY,records:Object.fromEntries([1,2,3,4].map(i=>[i+":"+i*1000,row(i)])),tails:[{id:1,flightKey:"4:4000",nextIndex:3,duties:[1,2,3,4].map(row)}],queue:[]}},airlineProfile:{balance:1000,operatingNetUsd:1000}});
const CHUNK=archiveChunkKey("0:0");
const raw=s=>({schema:1,state:s,historySeparated:true});
// A transaction-local working copy models IndexedDB's atomic publication and
// request ordering. Real browser acceptance separately exercises IndexedDB.
function fakeStore(entries){
 let disk=new Map(entries);const reads=[],writes=[];
 function begin(failKey=null){
  const working=new Map(disk),queue=[],tx={error:null};let aborted=false,scheduled=false;
  function enqueue(fn){queue.push(fn);if(!scheduled){scheduled=true;queueMicrotask(run);}}
  function run(){if(aborted)return;if(queue.length){queue.shift()();queueMicrotask(run);return;}disk=working;tx.oncomplete?.();}
  function write(key,fn){writes.push(key);enqueue(()=>{if(key===failKey){tx.error=Error("simulated write failure");tx.abort();return;}fn();});}
  const store={get(key){reads.push(key);const r={};enqueue(()=>{r.result=structuredClone(working.get(key));r.onsuccess?.();});return r;},put(value,key){write(key,()=>working.set(key,structuredClone(value)));},delete(key){write(key,()=>working.delete(key));}};
  tx.objectStore=()=>store;tx.abort=()=>{if(aborted)return;aborted=true;queueMicrotask(()=>tx.onabort?.());};return tx;
 }
 return {begin,reads,writes,read:k=>structuredClone(disk.get(k)),reset(){reads.length=0;writes.length=0;}};
}
const dbFor=s=>fakeStore([[PRIMARY_SAVE_KEY,raw(s)],[UNDO_SAVE_KEY,[{revision:6}]]]);
const run=(db,fn,needsHistory=false,failKey=null)=>runSaveTransaction(db.begin(failKey),"saves",fn,()=>({schema:1,state:fixture(),history:[]}),{needsHistory});
const sync=c=>({...c,state:{...c.state,revision:c.state.revision+1}});
test("durable partition round-trips every record, exact key order, finance and duty references",()=>{
 const s=fixture(),p=splitStoredFlightArchive(s);assert.deepEqual(p.manifest.archivedKeys,["1:1000","2:2000"]);
 assert.deepEqual(Object.keys(p.state.poeOperations.lifecycle.records),["3:3000","4:4000"]);
 assert.equal(JSON.stringify(hydrateStoredFlightArchive({...raw(p.state),flightArchive:p.manifest},p.archive)),JSON.stringify(s));
 assert.equal(s.poeOperations.lifecycle.records["1:1000"].settlement.net,100);
});
test("first normal write separates the archive; subsequent unchanged writes touch only primary",async()=>{
 const s=fixture(),db=dbFor(s);assert.deepEqual(await run(db,c=>c),s);assert.deepEqual(db.writes,[]);
 const first=await run(db,sync);assert.equal(first.revision,8);assert.equal(db.read(CHUNK).generation,8);
 assert.deepEqual(db.writes,[CHUNK,PRIMARY_SAVE_KEY]);db.reset();
 const second=await run(db,sync);assert.equal(second.revision,9);assert.equal(db.read(PRIMARY_SAVE_KEY).flightArchive.generation,8);
 assert.deepEqual(db.reads,[PRIMARY_SAVE_KEY,CHUNK]);assert.deepEqual(db.writes,[PRIMARY_SAVE_KEY]);
 assert.deepEqual(await run(db,c=>c),second);assert.deepEqual(db.read(UNDO_SAVE_KEY),[{revision:6}]);
});
test("failure writing either archive or primary leaves previous complete checkpoint and undo intact",async()=>{
 for(const fail of [CHUNK,PRIMARY_SAVE_KEY]){
  const s=fixture(),db=dbFor(s);await assert.rejects(run(db,sync,false,fail),/simulated write failure/);
  assert.deepEqual(db.read(PRIMARY_SAVE_KEY),raw(s));assert.equal(db.read(CHUNK),undefined);assert.deepEqual(db.read(UNDO_SAVE_KEY),[{revision:6}]);
 }
 const db=dbFor(fixture());await run(db,sync);const old=db.read(PRIMARY_SAVE_KEY),archive=db.read(CHUNK);
 await assert.rejects(run(db,c=>{const n=sync(c);n.state=structuredClone(n.state);n.state.poeOperations.lifecycle.records["1:1000"].groundPreview.history.push({extra:1});return n;},false,PRIMARY_SAVE_KEY),/simulated write failure/);
 assert.deepEqual(db.read(PRIMARY_SAVE_KEY),old);assert.deepEqual(db.read(CHUNK),archive);
});
test("missing, stale, duplicate or overlapping archive metadata fails closed",async()=>{
 const p=splitStoredFlightArchive(fixture()),primary={...raw(p.state),flightArchive:p.manifest};
 for(const invalid of [null,{...p.archive,generation:0},{...p.archive,records:{...p.archive.records,extra:row(9)}}])assert.throws(()=>hydrateStoredFlightArchive(primary,invalid),/Invalid local flight archive/);
 const dup=structuredClone(primary);dup.flightArchive.keys.push("1:1000");assert.throws(()=>hydrateStoredFlightArchive(dup,p.archive),/Invalid local flight archive/);
 const overlap=structuredClone(primary);overlap.state.poeOperations.lifecycle.records["1:1000"]=row(1);assert.throws(()=>hydrateStoredFlightArchive(overlap,p.archive),/Invalid local flight archive/);
 const db=fakeStore([[PRIMARY_SAVE_KEY,primary],[UNDO_SAVE_KEY,[]]]);await assert.rejects(run(db,sync),/Invalid local flight archive/);assert.deepEqual(db.writes,[]);
});
test("automatic checkpoint rejects lost archived flights, changed milestones and changed cash",async()=>{
 const db=dbFor(fixture());await run(db,sync);const before=db.read(PRIMARY_SAVE_KEY);
 for(const mutate of [s=>delete s.poeOperations.lifecycle.records["1:1000"],s=>s.poeOperations.lifecycle.records["1:1000"].actual.IN++,s=>s.poeOperations.lifecycle.records["1:1000"].settlement.net++]){
  await assert.rejects(run(db,c=>{const n=sync(c);n.state=structuredClone(n.state);mutate(n.state);return n;}),/cannot discard archived/);
  assert.deepEqual(db.read(PRIMARY_SAVE_KEY),before);
 }
 await assert.rejects(run(db,c=>{assert.equal(c.state.revision,8);throw Error("Save changed in another tab");}),/Save changed/);
});
test("changed archive payload is written atomically; explicit undo and reset retain full snapshots",async()=>{
 const db=dbFor(fixture());const old=await run(db,sync);db.reset();
 const changed=await run(db,c=>{const n=sync(c);n.state=structuredClone(n.state);n.state.poeOperations.lifecycle.records["1:1000"].groundPreview.history.push({extra:1});return n;});
 assert.deepEqual(db.writes,[CHUNK,PRIMARY_SAVE_KEY]);assert.equal(db.read(CHUNK).generation,9);
 const replacement=await run(db,c=>({...c,state:{revision:10},history:[c.state,...c.history]}),true);
 assert.deepEqual(replacement,{revision:10});assert.equal(db.read(CHUNK),undefined);assert.equal(db.read(PRIMARY_SAVE_KEY).flightArchive,undefined);
 assert.deepEqual(db.read(UNDO_SAVE_KEY)[0],changed);
 const restored=await run(db,c=>({...c,state:{...c.history[0],revision:11},history:[c.state,...c.history]}),true);
 assert.deepEqual(restored,{...changed,revision:11});assert.deepEqual(hydrateArchiveLayout(db.read(PRIMARY_SAVE_KEY),{archive:assembleArchive(db.read(PRIMARY_SAVE_KEY),new Map([["0:0",db.read(CHUNK)]]))}),restored);assert.equal(old.revision,8);
});

test("v3 single-key archive stays readable and migrates only on successful write",async()=>{
 const s=fixture(),p=splitStoredFlightArchive(s),primary={...raw(p.state),flightArchive:p.manifest};
 const db=fakeStore([[PRIMARY_SAVE_KEY,primary],[FLIGHT_ARCHIVE_KEY,p.archive],[UNDO_SAVE_KEY,[]]]);
 assert.deepEqual(await run(db,c=>c),s);assert.deepEqual(db.writes,[]);
 await assert.rejects(run(db,sync,false,PRIMARY_SAVE_KEY),/simulated write failure/);
 assert.deepEqual(db.read(PRIMARY_SAVE_KEY),primary);assert.deepEqual(db.read(FLIGHT_ARCHIVE_KEY),p.archive);assert.equal(db.read(CHUNK),undefined);
 const next=await run(db,sync);assert.equal(db.read(PRIMARY_SAVE_KEY).flightArchive.version,2);assert.equal(db.read(FLIGHT_ARCHIVE_KEY),undefined);assert.deepEqual(await run(db,c=>c),next);
});
test("missing or stale chunk stops transaction; no incomplete checkpoint published",async()=>{
 const db=dbFor(fixture());await run(db,sync);const primary=db.read(PRIMARY_SAVE_KEY),chunk=db.read(CHUNK);
 for(const c of [undefined,{...chunk,generation:0},{...chunk,records:{...chunk.records,extra:row(9)}}]){
  const broken=fakeStore([[PRIMARY_SAVE_KEY,primary],[CHUNK,c],[UNDO_SAVE_KEY,[]]]);
  await assert.rejects(run(broken,sync),/Invalid local flight archive/);assert.deepEqual(broken.writes,[]);
 }
});

test("stale prepared revision is rejected before any archive reads",async()=>{
 const db=dbFor(fixture());await run(db,sync);db.reset();
 await assert.rejects(runSaveTransaction(db.begin(),"saves",()=>{throw Error("callback must not run");},()=>({schema:1,state:fixture(),history:[]}),{needsHistory:false,expectedRevision:7}),/Save changed/);
 assert.deepEqual(db.reads,[PRIMARY_SAVE_KEY]);assert.deepEqual(db.writes,[]);
});
