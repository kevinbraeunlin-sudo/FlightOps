import test from "node:test";
import assert from "node:assert/strict";
import {queueGhostWave,retireGhostDepartures,processGhostQueue} from "../src/poeGhostTraffic.js";
import {offset} from "../src/runwayPlanning.js";
const at=Date.UTC(2026,11,7),state={cursor:at,tails:[],records:{},initialStands:{},queue:[]};
test("wave schedules deterministic live injections with explicit bounds",()=>{
 const command={direction:"arrival",carrier:"DLH",modelId:"a320neo",count:3,intervalSeconds:120};
 const next=queueGhostWave(state,command);assert.deepEqual(next.ghostQueue.map(q=>q.at),[at,at+120000,at+240000]);assert.equal(state.ghostQueue,undefined);
 assert.throws(()=>queueGhostWave(state,{...command,count:21}));assert.throws(()=>queueGhostWave(state,{...command,modelId:"no"}));
 assert.deepEqual(queueGhostWave(state,command),next);
});
test("ghost departure despawn only after actual airborne 10 NM boundary, no fake arrival",()=>{
 const o={lat:48.69,lng:9.22},r={ghost:{direction:"departure"},actual:{OUT:at-2000,OFF:at-1000},groundPreview:{pose:{...offset(o,90,9),airborne:true},tower:{stage:"Handoff",plan:{runwayEndPoint:o}}}};
 const s={...state,tails:[{id:1,phase:"Airborne",flightKey:"a"}],records:{a:r}};
 retireGhostDepartures(s);assert.equal(s.tails.length,1);
 r.groundPreview.pose={...offset(o,90,10.01),airborne:true};retireGhostDepartures(s);
 assert.equal(s.tails.length,0);assert.equal(s.ghostArchive.length,1);assert.equal(s.ghostArchive[0].actual.IN,undefined);assert.equal(s.ghostArchive[0].actual.ON,undefined);
});
