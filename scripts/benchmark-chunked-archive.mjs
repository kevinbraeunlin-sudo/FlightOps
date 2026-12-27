// Synthetic storage payload comparison, not operational flight evidence.
import assert from "node:assert/strict";
import {DAY} from "../src/dispatchConstants.js";
import {splitStoredFlightArchive} from "../src/durableFlightArchive.js";
import {planArchiveLayout,assembleArchive,hydrateArchiveLayout} from "../src/chunkedFlightArchive.js";
const records={};
function row(i,day){const scheduled=day*DAY+i*1000;return {routeId:i,scheduled,aircraftId:1,status:"complete",actual:{OUT:scheduled,OFF:scheduled+100,ON:scheduled+200,IN:scheduled+300},arrivalStand:{status:"Released"},groundPreview:{stage:"On-block",history:Array.from({length:20},(_,j)=>({j,pose:{lat:19,lng:-99}}))},settlement:{net:i}};}
for(let d=0;d<50;d++)for(let i=1;i<=240;i++){const r=row(i,d);records[i+":"+r.scheduled]=r;}
const state={revision:7,poeOperations:{lifecycle:{cursor:52*DAY,records,tails:[],queue:[]}}};
const first=planArchiveLayout(state,{archive:null,chunks:new Map(),legacy:false}),chunks=new Map([...first.writes.values()].map(c=>[c.id,c])),raw={state:first.state,flightArchive:first.manifest},prior={archive:assembleArchive(raw,chunks),chunks,legacy:false};
const next=structuredClone(state);next.revision++;const added=row(241,49);next.poeOperations.lifecycle.records[added.routeId+":"+added.scheduled]=added;
const whole=splitStoredFlightArchive(next,prior.archive),p=planArchiveLayout(next,prior),warm=planArchiveLayout({...state,revision:8},prior);
for(const c of p.writes.values())chunks.set(c.id,c);
const result={state:p.state,flightArchive:p.manifest};assert.deepEqual(hydrateArchiveLayout(result,{archive:assembleArchive(result,chunks)}),next);
assert.equal(p.writes.size,1);assert.equal(warm.writes.size,0);
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
console.log(JSON.stringify({kind:"synthetic-archive-write-payload",node:process.version,initialRecords:12000,newRecords:12001,chunkCount:p.manifest.chunks.length,changedChunks:p.writes.size,warmChunkWrites:warm.writes.size,oldArchiveBytes:bytes(whole.archive),newChangedArchiveBytes:[...p.writes.values()].reduce((n,c)=>n+bytes(c),0),oldPrimaryBytes:bytes({state:whole.state,flightArchive:whole.manifest}),newPrimaryBytes:bytes(result)},null,2));
