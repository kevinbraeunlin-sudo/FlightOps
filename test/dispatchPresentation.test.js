import test from "node:test";
import assert from "node:assert/strict";
import {dispatchPresentation,displayMotionClock,replayPriority} from "../src/dispatchPresentation.js";
import {motionTime} from "../src/aircraftMotion.js";
const minute=60000,base=Date.UTC(2026,11,7,6);
test("map animation never moves ahead of a processed minute or jumps back during delayed sync",()=>{
 for(const rate of [1,2,5,10]){
  const cursor=base+120,wall=100000;
  const before=displayMotionClock(cursor,base+minute-100,wall,rate,false);
  const last=motionTime(before,wall+250);
  assert.equal(last,base+minute-1);
  const delayed=displayMotionClock(cursor,base+minute+200,wall+300,rate,false);
  assert.equal(delayed.catchingUp,true);assert.equal(motionTime(delayed,wall+800),last);
  const resumed=displayMotionClock(base+minute+100,base+minute+400,wall+800,rate,false);
  assert.ok(motionTime(resumed,wall+800)>last);
 }
});
test("suspension, pause and intentional rewind use authoritative bounds",()=>{
 assert.equal(motionTime(displayMotionClock(base,base+5,10),10+3600000),base+1505);
 assert.equal(dispatchPresentation(base,base+3600000).at,base+minute-1);
 assert.equal(motionTime(displayMotionClock(base,base+500,10,10,true),1000),base+500);
 assert.equal(motionTime(displayMotionClock(base,base-1000,10),1000),base);
 assert.equal(replayPriority(base,base+5*minute),false);assert.equal(replayPriority(base,base+5*minute+1),true);
});
