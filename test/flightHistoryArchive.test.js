import test from "node:test";
import assert from "node:assert/strict";
import {createFlightHistoryArchive,mergeArchivedHandoffs,FLIGHT_ARCHIVE_AGE_MS,runwayHistoryRecordClosed} from "../src/flightHistoryArchive.js";
const DAY=FLIGHT_ARCHIVE_AGE_MS,cursor=3*DAY,key=i=>i+":"+i*1000;
const row=i=>({routeId:i,scheduled:i*1000,aircraftId:1,status:"complete",actual:{OUT:0,OFF:1000,ON:2000,IN:3000},arrivalStand:{status:"Released"},groundPreview:{stage:"On-block",motion:{complete:true},landingHandoff:{at:2000,modelId:"777-300er",destinationId:1,runway:{ident:"23L"}},history:[{i}]},booking:{transported:{economy:120}},settlement:{net:i*100}});
const fixture=()=>({cursor,records:Object.fromEntries(Array.from({length:8},(_,i)=>[key(i+1),row(i+1)])),tails:[{id:1,flightKey:key(8),arrivalServiceKey:null,nextIndex:7,duties:Array.from({length:8},(_,i)=>row(i+1))}],queue:[]});
test("private archive removes only old unreferenced rows, rejoins exact order and complete payload",()=>{
 const s=fixture(),before=JSON.stringify(s),a=createFlightHistoryArchive(s);
 assert.equal(a.archivedCount,6);assert.deepEqual(Object.keys(a.liveState.records),[key(7),key(8)]);
 assert.equal(JSON.stringify(a.restore(a.liveState)),before);assert.equal(JSON.stringify(s),before);
 const next=structuredClone(a.liveState);next.records[key(8)].status="active";
 const restored=a.restore(next);assert.equal(restored.records[key(8)].status,"active");assert.deepEqual(restored.records[key(1)],s.records[key(1)]);
 assert.equal(restored.records[key(1)].settlement.net,100);assert.equal(restored.tails[0].duties.length,8);
});
test("recent arrivals, occupied stands, pending service and active controllers stay live",()=>{
 const s=fixture();s.records[key(1)].actual.IN=cursor-DAY+1;
 s.records[key(2)].arrivalStand.status="Occupied";s.records[key(3)].arrivalService={status:"active"};
 s.records[key(4)].groundPreview.crossing={clearedAt:null};s.records[key(5)].groundPreview.motion.complete=false;
 const a=createFlightHistoryArchive(s);assert.equal(a.archivedCount,1);assert.equal(Object.hasOwn(a.liveState.records,key(6)),false);
 assert.equal(runwayHistoryRecordClosed(s.records[key(4)]),false);assert.deepEqual(a.restore(a.liveState),s);
});
test("pending duties, queued cleanup and live predecessor keys cannot leave movement state",()=>{
 const s=fixture();s.tails[0].nextIndex=4;s.tails[0].flightKey=key(5);s.tails[0].arrivalServiceKey=key(1);
 s.queue.push({key:key(2)});s.records[key(5)].turnaround={previousFlightKey:key(3)};
 const a=createFlightHistoryArchive(s);assert.equal(a.archivedCount,0);
 const t=fixture();t.records[key(8)].actual={};t.records[key(8)].status="planned";t.records[key(8)].plannedPredecessorKey=key(1);
 const b=createFlightHistoryArchive(t);assert.ok(Object.hasOwn(b.liveState.records,key(1)));assert.equal(b.archivedCount,5);
});
test("full handoff history and tie order are preserved without scanning archived payloads",()=>{
 const s=fixture();s.records[key(2)].groundPreview.landingHandoff=null;
 // Interleave archived and live rows; equal timestamps preserve source order.
 s.records[key(4)].arrivalStand.status="Occupied";
 s.records[key(3)].groundPreview.lastMissedHandoff={at:1000};delete s.records[key(3)].groundPreview.landingHandoff;
 const a=createFlightHistoryArchive(s),live=Object.entries(a.liveState.records).flatMap(([k,r])=>{const h=r.groundPreview.landingHandoff??r.groundPreview.lastMissedHandoff;return h?[[k,h]]:[];});
 const expected=Object.values(s.records).flatMap(r=>{const h=r.groundPreview.landingHandoff??r.groundPreview.lastMissedHandoff;return h?[h]:[];});
 assert.deepEqual(mergeArchivedHandoffs(live,a.handoffs),expected);
});
test("developer ghosts, active tows and explicit reference mode bypass archive",()=>{
 for(const patch of [{ghostQueue:[{}]},{ghostArchive:[{}]},{groundTows:{1:{}}}]){
  const s={...fixture(),...patch};assert.equal(createFlightHistoryArchive(s).liveState,s);
 }
 const s=fixture();assert.equal(createFlightHistoryArchive(s,{enabled:false}).liveState,s);
 s.records[key(1)].ghost={direction:"arrival"};assert.equal(createFlightHistoryArchive(s).liveState,s);
});
test("malformed history is retained; missing or inserted live records fail closed",()=>{
 const s=fixture();delete s.records[key(1)].actual.OFF;s.records[key(2)].groundPreview.tower={stage:"Handoff",offAt:1000,plan:{key:"05/23"}};
 s.records[key(3)].groundPreview.pose={airborne:true};const a=createFlightHistoryArchive(s);
 for(const i of [1,2,3])assert.ok(Object.hasOwn(a.liveState.records,key(i)));
 const missing=structuredClone(a.liveState);delete missing.records[key(7)];assert.throws(()=>a.restore(missing),/scope/);
 const inserted=structuredClone(a.liveState);inserted.records[key(4)]=row(4);assert.throws(()=>a.restore(inserted),/scope/);
 assert.deepEqual(a.restore(a.liveState),s);
});
