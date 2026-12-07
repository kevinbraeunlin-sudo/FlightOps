import test from "node:test";import assert from "node:assert/strict";
import {taxiControlTiming,controlledTaxiTime,observeTaxiOut,validateTaxiOutObservation} from "../src/taxiOutTiming.js";
const t=Date.UTC(2026,11,7,11);
test("controlled taxi timing preserves pushback and scales later elapsed time",()=>{
 const {durationMs,...control}=taxiControlTiming({durationMs:120000,reverse:{durationMs:20000}},4,55);
 assert.equal(durationMs,201818);assert.deepEqual(controlledTaxiTime(control,10000),{elapsed:10000,scale:1});assert.equal(controlledTaxiTime(control,40000).elapsed,31000);
 assert.ok(Math.abs(controlledTaxiTime(control,durationMs).elapsed-120000)<1);
});
test("actual taxi time recorded only on takeoff, idempotent on reload and catchup",()=>{
 const f={aircraftId:1,departure:t,motionProfile:{},groundDeparture:{durationMs:240000,trafficControl:{plannedMs:180000}}};
 assert.equal(observeTaxiOut(f,t+239999),f);
 const measured=observeTaxiOut(f,t+600000);assert.deepEqual(measured.taxiOutObservation,{version:1,outAt:t,takeoffAt:t+240000,plannedMs:180000,actualMs:240000});
 assert.equal(observeTaxiOut(measured,t+1000000),measured);assert.deepEqual(validateTaxiOutObservation(measured.taxiOutObservation,measured),measured.taxiOutObservation);
 assert.throws(()=>validateTaxiOutObservation({...measured.taxiOutObservation,actualMs:1},measured));
});
