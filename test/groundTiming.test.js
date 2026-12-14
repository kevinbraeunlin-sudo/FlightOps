import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT} from "../src/aircraft.js";
import {defaultGroundTiming,turnaroundPrediction} from "../src/groundTiming.js";
import {recordCompletedBlock,flightPhaseMinutes,learnedFlightPhases,learnedTurnaroundMinutes,validateBlockHistory} from "../src/blockHistory.js";
import {validateSchedule,continuationDraft} from "../src/schedule.js";
const t=Date.UTC(2026,11,3,7),M=60000;
const a={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"Europe/Berlin"},b={...a,id:2,ident:"EDDF",icao:"EDDF",iata:"FRA",name:"Frankfurt",lat:50,lng:8};
const r=validateSchedule({id:1,origin:a,destination:b,flightNumber:"100",departure:"09:00",days:[0,1,2,3,4,5,6],modelIds:["a350-900"],blockMinutes:60,enabled:true});
function sample(i,extra={}){const outAt=t+i*86400000;return {status:"completed",flightId:"phase-"+i,originAirportId:2,destinationAirportId:1,modelId:"a350-900",source:"observed",outAt,offAt:outAt+15*M,onAt:outAt+55*M,inAt:outAt+65*M,scheduledOutAt:outAt-5*M,scheduledInAt:outAt+55*M,previousInAt:outAt-140*M,groundReadyAt:outAt-30*M,boardingStartAt:outAt-80*M,boardingEndAt:outAt-35*M,delayCauses:["ATC"],...extra};}
test("every market type has appropriate ground allowance; boarding is included",()=>{for(const m of AIRCRAFT.filter(x=>x.marketEligible)){const v=defaultGroundTiming(m.id);assert.ok(v.turnaround>v.boarding);assert.equal(v.boarding===0,m.role==="cargo");}assert.equal(defaultGroundTiming("a318-100").turnaround,60);assert.equal(defaultGroundTiming("a350-900").turnaround,105);assert.equal(defaultGroundTiming("a350-1000").turnaround,120);assert.equal(turnaroundPrediction(2,["a318-100","a350-1000"]).minutes,120);});
test("return uses type-dependent ground allowance",()=>{const p={operationsMode:"point",routes:[r],blockHistory:[]};assert.equal(continuationDraft(p,r,"return",t).departure,"11:45");assert.equal(continuationDraft(p,{...r,modelIds:["a318-100"]},"return",t).departure,"11:00");});
test("flight phase validation preserves chronology, delays and boarding",()=>{const h=recordCompletedBlock({},sample(0)).blockHistory;const p=flightPhaseMinutes(h[0]);assert.equal(p.taxiOut,15);assert.equal(p.airborne,40);assert.equal(p.taxiIn,10);assert.equal(p.block,65);assert.equal(p.groundTime,140);assert.equal(p.serviceTime,110);assert.equal(p.boarding,45);assert.equal(p.departureDeviation,5);assert.equal(p.arrivalDeviation,10);assert.equal(h[0].delayCauses[0],"ATC");assert.throws(()=>validateBlockHistory([sample(0,{offAt:t-1})]));assert.throws(()=>validateBlockHistory([sample(0,{groundReadyAt:t+1})]));});
test("airport-specific taxi and readiness learning uses completed observations, not idle time",()=>{let p={};for(let i=0;i<3;i++)p=recordCompletedBlock(p,sample(i));const h=p.blockHistory,v=learnedFlightPhases(h,2,1,"a350-900");assert.equal(v.taxiOut.minutes,15);assert.equal(v.taxiIn.minutes,10);assert.equal(v.airborne.minutes,40);assert.equal(learnedTurnaroundMinutes(h,2,"a350-900").minutes,110);assert.equal(turnaroundPrediction(2,["a350-900"],h).minutes,110);assert.equal(continuationDraft({...p,operationsMode:"point",routes:[r]},r,"return",t).departure,"11:50");assert.equal(learnedTurnaroundMinutes(h,1,"a350-900"),null);});
test("old records and incomplete phases remain valid without inventing timestamps",()=>{const x=sample(0);const h=validateBlockHistory([{flightId:x.flightId,originAirportId:2,destinationAirportId:1,modelId:x.modelId,source:x.source,outAt:x.outAt,inAt:x.inAt}]);assert.equal(flightPhaseMinutes(h[0]).taxiOut,null);assert.equal(learnedTurnaroundMinutes(h,2,x.modelId),null);});

import {defaultGroundProfile,groundProfileStats,resizeGroundProfile,validateGroundProfile,saveGroundProfile} from "../src/groundTiming.js";
test("type turnaround uses the existing task profile and no second setting",()=>{
 for(const id of ["a320neo","a380-800","747-8","777f"]){
  const base=defaultGroundProfile(id),copy=JSON.stringify(base),target=groundProfileStats(base).minutes+15;
  const next=resizeGroundProfile(base,target);
  assert.equal(groundProfileStats(next).minutes,target);
  assert.deepEqual(validateGroundProfile(next),next);
  assert.equal(JSON.stringify(base),copy);
  const p=saveGroundProfile({fleet:[{modelId:id}],groundProfiles:[]},next);
  assert.equal(turnaroundPrediction(1,[id],[],p.groundProfiles).minutes,target);
  assert.throws(()=>resizeGroundProfile(base,1));assert.throws(()=>resizeGroundProfile(base,721));
 }
});
