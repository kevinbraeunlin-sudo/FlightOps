import test from "node:test";
import assert from "node:assert/strict";
import {initLabEngines,stepLabEngines,labCursor,labMode} from "../src/labEngineMode.js";
const MIN=60000,DAY=86400000;
function fixture(){
 const calls=[];
 const tick=(name)=>(state,cursor)=>{calls.push([name,cursor]);return {...state,cursor};};
 const init={initLegacy:()=>{calls.push(["initLegacy"]);return {cursor:0,stands:[1]};},initLive:seed=>{assert.deepEqual(seed.stands,[1]);calls.push(["initLive"]);return {cursor:0};},initScripted:()=>{calls.push(["initScripted"]);return {cursor:0};}};
 return {calls,init,advance:{advanceLegacy:tick("legacy"),advanceLive:tick("live"),advanceScripted:tick("scripted")}};
}
test("live Ground uses legacy only to seed stands, never advances legacy",()=>{
 const f=fixture(),s=initLabEngines("live",f.init);
 assert.equal(s.dispatch,null);assert.deepEqual(f.calls,[["initLegacy"],["initLive"]]);
 const a=stepLabEngines(s,65001,DAY,f.advance);
 assert.equal(labCursor(a),65000);assert.equal(a.dispatch,null);assert.deepEqual(f.calls.at(-1),["live",65000]);assert.equal(f.calls.length,3);
});
test("legacy and scripted modes never initialize or advance the other engine",()=>{
 for(const mode of ["legacy","scripted"]){
  const f=fixture(),s=initLabEngines(mode,f.init),a=stepLabEngines(s,65001,DAY,f.advance);
  assert.equal(labCursor(a),MIN);assert.deepEqual(f.calls,[[mode==="legacy"?"initLegacy":"initScripted"],[mode,MIN]]);
  assert.equal(mode==="legacy"?a.lifecycle:a.dispatch,null);
 }
});
test("explicit comparison has live second checkpoints and legacy minute checkpoints",()=>{
 const f=fixture(),s=initLabEngines("compare",f.init),a=stepLabEngines(s,65001,DAY,f.advance);
 assert.equal(labCursor(a),65000);assert.equal(a.dispatch.cursor,MIN);
 assert.deepEqual(f.calls,[["initLegacy"],["initLive"],["live",65000],["legacy",MIN]]);
});
test("chunk bound, end cap, no-op, invalid mode and rewind",()=>{
 const f=fixture(),s=initLabEngines("live",f.init);
 assert.equal(stepLabEngines(s,999,DAY,f.advance),s);
 const a=stepLabEngines(s,DAY,DAY,f.advance);assert.equal(labCursor(a),60*MIN);
 assert.equal(labCursor(stepLabEngines(a,DAY,60*MIN+5000,f.advance)),60*MIN+5000);
 assert.throws(()=>stepLabEngines(a,0,DAY,f.advance));assert.throws(()=>labMode("invalid"));assert.throws(()=>labMode("constructor"));
});
test("failed live execution does not invoke legacy as fallback",()=>{
 const f=fixture(),s=initLabEngines("compare",f.init);
 assert.throws(()=>stepLabEngines(s,MIN,DAY,{...f.advance,advanceLive:()=>{throw Error("stopped");}}),/stopped/);
 assert.equal(labCursor(s),0);assert.equal(f.calls.length,2);
});

test("comparison does not call legacy between minute checkpoints",()=>{
 const f=fixture(),s=initLabEngines("compare",f.init),a=stepLabEngines(s,1000,DAY,f.advance);
 assert.equal(a.dispatch,s.dispatch);assert.deepEqual(f.calls,[["initLegacy"],["initLive"],["live",1000]]);
 const b=stepLabEngines(a,MIN,DAY,f.advance);assert.equal(b.dispatch.cursor,MIN);assert.deepEqual(f.calls.at(-1),["legacy",MIN]);
});
