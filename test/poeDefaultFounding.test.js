import test from "node:test";
import assert from "node:assert/strict";
import {createState,transition} from "../src/clockCore.js";
import {validateState} from "../src/storage.js";
import {operationsAuthority,automaticSyncDue} from "../src/operationsAuthority.js";
import {canSelectPoe} from "../src/poeOperations.js";
import {liveRunwayIntrusion,liveShape} from "../src/liveAircraftGround.js";
import {protectedFootprintsOverlap} from "../src/aircraftFootprints.js";
const at=Date.UTC(2026,11,7,6),home={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"UTC"};
function draft(){
 let s=createState(at);
 for(const a of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])s=transition(s,a,at);
 s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},at);
 return transition(s,{type:"selectDraftHomebase",homebase:home},at);
}
test("player founding selects POE, never automatically starts legacy operations",()=>{
 const s=transition(draft(),{type:"foundPoeAirline"},at),restored=validateState(s);
 assert.equal(restored.poeMode,true);assert.equal(restored.poeOperations,undefined);
 assert.equal(operationsAuthority(restored).kind,"poe-setup");
 assert.equal(automaticSyncDue(operationsAuthority(restored),at+3600000),false);
 assert.throws(()=>transition(restored,{type:"startDispatcher"},at),/POE/);
 assert.equal(transition(restored,{type:"newGame",confirmed:true},at).poeMode,undefined);
});
test("historical founding remains available to old regression callers; selection cannot discard an active tow",()=>{
 const s=transition(draft(),{type:"foundAirline"},at);
 assert.equal(s.poeMode,undefined);assert.equal(canSelectPoe(s.airlineProfile),true);
 assert.equal(canSelectPoe({...s.airlineProfile,dispatch:{groundTows:{1:{}}}}),false);
 const selected=transition(s,{type:"selectPoeEngine",enabled:true,confirmed:true},at);
 assert.equal(selected.poeMode,true);assert.deepEqual(selected.airlineProfile,s.airlineProfile);
});
test("one footprint per runway query yields identical barrier results",()=>{
 const pose={...home,heading:90},shape=liveShape(pose,"a320neo",home,true);
 const barriers=[{key:"near",shape},{key:"far",shape:{...shape,x:1000}},{shape:{...shape,y:2}}];
 const expected=barriers.filter(r=>protectedFootprintsOverlap(liveShape(pose,"a320neo",home,true),r.shape)).map(r=>r.key??"unidentified");
 assert.deepEqual(liveRunwayIntrusion(pose,"a320neo",home,barriers,true),expected);
 assert.deepEqual(liveRunwayIntrusion(pose,"a320neo",home,[],true),[]);
});
