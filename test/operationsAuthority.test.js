import test from "node:test";
import assert from "node:assert/strict";
import {operationsAuthority,automaticSyncDue,legacyForecastEligible,interruptForecastForSync} from "../src/operationsAuthority.js";
const at=600000,tail={id:1},checkpoint={cursor:at,tails:[tail],groundTows:{}},profile={fleet:[tail],routes:[{enabled:true}],dispatch:checkpoint};
test("no airline and POE setup cannot start an automatic legacy calculation",()=>{
 const none=operationsAuthority(null),staged=operationsAuthority({airlineProfile:profile,poeMode:true});
 assert.equal(none.kind,"none");assert.equal(automaticSyncDue(none,at),false);
 assert.equal(staged.kind,"poe-setup");assert.equal(staged.legacyCheckpoint,checkpoint);
 assert.equal(staged.checkpoint,null);assert.equal(staged.cursor,null);assert.equal(staged.canTow,false);
 assert.equal(automaticSyncDue(staged,at+600000),false);assert.equal(legacyForecastEligible(staged,at),false);
});
test("legacy checkpoints keep their minute and towing cadence",()=>{
 const a=operationsAuthority({airlineProfile:profile});
 assert.equal(a.kind,"legacy");assert.equal(a.checkpoint,checkpoint);assert.equal(a.canTow,true);
 assert.equal(automaticSyncDue(a,at-1),false);assert.equal(automaticSyncDue(a,at+59999),false);assert.equal(automaticSyncDue(a,at+60000),true);
 assert.equal(legacyForecastEligible(a,at),true);assert.equal(legacyForecastEligible(a,at-1),false);assert.equal(legacyForecastEligible(a,at+60000),false);
 const tow=operationsAuthority({airlineProfile:{...profile,dispatch:{...checkpoint,groundTows:{1:{}}}}});
 assert.equal(automaticSyncDue(tow,at+999),false);assert.equal(automaticSyncDue(tow,at+1000),true);
 assert.equal(legacyForecastEligible(tow,at),false);assert.equal(interruptForecastForSync(tow,at),true);
 assert.equal(automaticSyncDue(operationsAuthority({airlineProfile:{...profile,dispatch:undefined}}),at),true);
});
test("POE has exclusive authority with unchanged pause, rewind and replay thresholds",()=>{
 const runtime={lifecycle:{cursor:at,groundTows:{}}},state={poeMode:true,poeOperations:runtime,airlineProfile:{...profile,dispatch:undefined}};
 const before=JSON.stringify(state),a=operationsAuthority(state);
 assert.equal(a.kind,"poe");assert.equal(a.checkpoint,runtime.lifecycle);assert.equal(a.poeRuntime,runtime);assert.equal(a.canTow,true);
 assert.equal(legacyForecastEligible(a,at),false);
 assert.equal(automaticSyncDue(a,at-1),false);assert.equal(automaticSyncDue(a,at+4999),false);assert.equal(automaticSyncDue(a,at+5000),true);
 assert.equal(automaticSyncDue(a,at+999,true),false);assert.equal(automaticSyncDue(a,at+1000,true),true);
 assert.equal(interruptForecastForSync(a,at+300000),false);assert.equal(interruptForecastForSync(a,at+300001),true);
 assert.equal(JSON.stringify(state),before);
});
