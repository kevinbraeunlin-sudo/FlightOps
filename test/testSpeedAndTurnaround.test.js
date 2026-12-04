import test from "node:test";import assert from "node:assert/strict";
import {createState,transition,gameTime} from "../src/clock.js";
import {validateState,makeExport,readExport} from "../src/storage.js";
import {motionTime} from "../src/aircraftMotion.js";
import {turnaroundCountdown} from "../src/turnaroundCountdown.js";
const t=Date.UTC(2026,11,4,10),min=60000;
test("old save and new test rate survive storage and export",()=>{const old=validateState(createState(t));assert.equal(old.timeRate,undefined);const s=validateState(transition(old,{type:"setTimeRate",rate:10},t));assert.equal(s.timeRate,10);assert.equal(gameTime(readExport(makeExport(s,t),t+min,3),t+min),t+10*min);assert.throws(()=>validateState({...s,timeRate:20}));});
test("animation uses the same multiplier, pause and bounded wall extrapolation",()=>{assert.equal(motionTime({at:t,wall:t,running:true,rate:10},t+100),t+1000);assert.equal(motionTime({at:t,wall:t,running:true,rate:10},t+5000),t+15000);assert.equal(motionTime({at:t,wall:t,running:false,rate:10},t+100),t);});
test("turnaround countdown starts on block and never includes airborne or blocked arrivals",()=>{const tail={status:"Turnaround",last:{arrival:t},readyAt:t+90*min};assert.equal(turnaroundCountdown(tail,t).label,"01:30:00");assert.equal(turnaroundCountdown(tail,t+30*min).label,"01:00:00");assert.equal(turnaroundCountdown(tail,t+45*min).progress,.5);assert.equal(turnaroundCountdown(tail,t+90*min),null);assert.equal(turnaroundCountdown({...tail,status:"En route"},t),null);assert.equal(turnaroundCountdown({...tail,last:{arrival:t,groundArrival:{blocked:true}}},t),null);});
