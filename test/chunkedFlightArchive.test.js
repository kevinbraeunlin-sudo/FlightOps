import test from "node:test";
import assert from "node:assert/strict";
import {DAY} from "../src/dispatchConstants.js";
import {ARCHIVE_CHUNK_SIZE,archiveChunkKey,assembleArchive,hydrateArchiveLayout,planArchiveLayout} from "../src/chunkedFlightArchive.js";
const empty=()=>({archive:null,chunks:new Map(),legacy:false});
const row=(i,day)=>({routeId:i,scheduled:day*DAY+i*1000,aircraftId:1,status:"complete",actual:{OUT:day*DAY+i*1000,OFF:day*DAY+i*1000+100,ON:day*DAY+i*1000+200,IN:day*DAY+i*1000+300},arrivalStand:{status:"Released"},groundPreview:{stage:"On-block",history:[{i}]},settlement:{net:i}});
function fixture(days=3,count=260){const records={};for(let d=0;d<days;d++)for(let i=1;i<=count;i++){const r=row(i,d);records[i+":"+r.scheduled]=r;}return {revision:7,poeOperations:{lifecycle:{cursor:(days+2)*DAY,records,tails:[],queue:[]}}};}
function snapshot(plan,previous=new Map()){
 const chunks=new Map(previous);for(const key of plan.deletes)chunks.delete(key.slice(archiveChunkKey("").length));for(const c of plan.writes.values())chunks.set(c.id,c);
 const raw={state:plan.state,flightArchive:plan.manifest};return {raw,chunks,archive:assembleArchive(raw,chunks),legacy:false};
}
test("bounded UTC day chunks preserve original record order, even when days interleave",()=>{
 const state=fixture();const records=state.poeOperations.lifecycle.records;state.poeOperations.lifecycle.records=Object.fromEntries(Object.entries(records).sort(([a],[b])=>a.localeCompare(b)));
 const p=planArchiveLayout(state,empty()),s=snapshot(p);assert.equal(p.writes.size,9);
 assert.ok(p.manifest.chunks.every(c=>c.keys.length<=ARCHIVE_CHUNK_SIZE));assert.equal(JSON.stringify(hydrateArchiveLayout(s.raw,s)),JSON.stringify(state));
});
test("append and late historical edit rewrite only affected blocks, unchanged writes skip all chunks",()=>{
 const state=fixture(),first=snapshot(planArchiveLayout(state,empty()));let next=structuredClone(state);next.revision++;
 const warm=planArchiveLayout(next,first);assert.equal(warm.writes.size,0);assert.equal(warm.deletes.size,0);
 const r=row(261,2);next.poeOperations.lifecycle.records[r.routeId+":"+r.scheduled]=r;
 const append=planArchiveLayout(next,first);assert.deepEqual([...append.writes.keys()],[archiveChunkKey("2:2")]);const added=snapshot(append,first.chunks);assert.deepEqual(hydrateArchiveLayout(added.raw,added),next);
 next=structuredClone(next);next.revision++;next.poeOperations.lifecycle.records["1:1000"].groundPreview.history.push({edited:true});
 const edit=planArchiveLayout(next,added);assert.deepEqual([...edit.writes.keys()],[archiveChunkKey("0:0")]);assert.deepEqual(hydrateArchiveLayout(snapshot(edit,added.chunks).raw,snapshot(edit,added.chunks)),next);
});
test("storage-only stress fixture over 10,000 rows preserves every ledger entry",()=>{
 const state=fixture(50,240),p=planArchiveLayout(state,empty()),s=snapshot(p);assert.equal(p.manifest.archivedKeys.length,12000);assert.equal(p.writes.size,100);assert.equal(JSON.stringify(hydrateArchiveLayout(s.raw,s)),JSON.stringify(state));
});
test("explicit replacement removes obsolete chunk keys",()=>{
 const first=snapshot(planArchiveLayout(fixture(),empty())),p=planArchiveLayout({revision:8},first);assert.equal(p.manifest,null);assert.equal(p.deletes.size,9);assert.equal(p.writes.size,0);
});
test("invalid block identifiers, generations, duplicate keys and missing rows fail closed",()=>{
 const s=snapshot(planArchiveLayout(fixture(),empty()));for(const mutate of [r=>r.flightArchive.chunks[0].id="primary",r=>r.flightArchive.chunks[0].keys.push(r.flightArchive.chunks[1].keys[0]),r=>r.flightArchive.chunks[0].generation++,r=>r.flightArchive.archivedKeys.pop()]){const raw=structuredClone(s.raw);mutate(raw);assert.throws(()=>assembleArchive(raw,s.chunks),/Invalid local flight archive/);}
 const chunks=new Map(s.chunks);chunks.delete("0:0");assert.throws(()=>assembleArchive(s.raw,chunks),/Invalid local flight archive/);
});
