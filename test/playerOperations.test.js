import test from "node:test";
import assert from "node:assert/strict";
import {archivedLegacySave,playerAction} from "../src/playerOperations.js";
import {runSimulationJob} from "../src/simulationJobs.js";
test("normal player actions cannot advance or mutate an archived legacy airline",()=>{
 const state={airlineProfile:{dispatch:{cursor:1000,flights:[{}]}}},before=JSON.stringify(state);
 assert.equal(archivedLegacySave(state),true);
 for(const type of ["syncDispatcher","startDispatcher","resetDispatcher","assignParkedStand","purchaseAircraft","saveSchedule","requestGroundTow","startAirlineTrial","syncAirlineTrial"])assert.throws(()=>playerAction(state,{type}));
 assert.throws(()=>runSimulationJob({type:"action",state,action:{type:"syncDispatcher"},wall:2000,player:true}));
 assert.throws(()=>playerAction(state,{type:"selectPoeEngine",enabled:false}));
 assert.equal(playerAction(state,{type:"selectPoeEngine",enabled:true,confirmed:true}).enabled,true);
 assert.equal(playerAction(state,{type:"newGame",confirmed:true}).type,"newGame");
 assert.equal(JSON.stringify(state),before);
});
test("new player founding uses POE and only running POE may synchronize",()=>{
 assert.equal(playerAction({}, {type:"foundAirline"}).type,"foundPoeAirline");
 const staged={airlineProfile:{},poeMode:true};
 assert.equal(archivedLegacySave(staged),false);
 assert.throws(()=>playerAction(staged,{type:"syncDispatcher"}));
 assert.equal(playerAction({...staged,poeOperations:{}},{type:"syncDispatcher"}).type,"syncDispatcher");
 assert.throws(()=>playerAction(staged,{type:"selectPoeEngine",enabled:false}));
});

test("test funding cannot be enabled through the player action boundary",()=>{
 const s={poeMode:true,airlineProfile:{unlimitedTestFunds:true}};
 assert.throws(()=>playerAction(s,{type:"setUnlimitedTestFunds",enabled:true}),/Test funding/);
 assert.equal(playerAction(s,{type:"setUnlimitedTestFunds",enabled:false}).enabled,false);
});
