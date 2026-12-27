import test from "node:test";import assert from "node:assert/strict";
import {createLifecycle,advanceLifecycle,applyLifecycleEvent,restoreLifecycle,handlingTimeline,createOwnedLifecycleTransitions} from "../src/progressiveLifecycle.js";
import {advanceProgressiveDay,initProgressiveDay,progressiveDayReport} from "../src/progressiveLifecycleLab.js";
import {defaultGroundProfile} from "../src/groundTiming.js";
import {createAirportDay,DAY_START,DAY_END} from "../src/munichDayLab.js";
const M=60000,day=DAY_START,a={id:1,icao:"EDDS",iata:"STR",lat:48.69,lng:9.22,zone:"UTC"},b={id:2,icao:"EDDM",iata:"MUC",lat:48.35,lng:11.78,zone:"UTC"};
const p={fleet:[{id:1,modelId:"a320neo",acquiredAt:day,location:a}],groundProfiles:[]},first=day+120*M,second=day+240*M;
const plan={version:1,from:day,to:day+86400000,rows:[{routeId:1,number:"101",aircraftId:1,originId:1,destinationId:2,scheduled:first,estimatedArrival:first+60*M},{routeId:2,number:"102",aircraftId:1,originId:2,destinationId:1,scheduled:second,estimatedArrival:second+60*M}]};
const init=()=>createLifecycle(p,plan,day);
const event=(s,kind,at,extra={})=>applyLifecycleEvent(s,{kind,at,tailId:1,flightKey:s.tails[0].flightKey,...extra});
test("boarding 40 min before STD, no double-counted handling, no automatic pushback",()=>{const s=init(),board=advanceLifecycle(s,first-40*M);assert.equal(board.tails[0].phase,"Boarding");assert.equal(board.tails[0].tasks.find(t=>t.id==="board").start,first-40*M);const ready=advanceLifecycle(s,first);assert.equal(ready.tails[0].phase,"Ready for departure");assert.deepEqual(ready.records["1:"+first].actual,{});assert.throws(()=>event(board,"OUT",first-10*M,{mode:"pushback"}));assert.throws(()=>event(ready,"OFF",first));assert.equal(s.tails[0].phase,"Parked");});
test("actual events progress in order; late arrival delays next boarding and retains history",()=>{let s=event(init(),"OUT",first,{mode:"pushback"});s=event(s,"PUSHBACK_COMPLETE",first+3*M);s=event(s,"HOLDING_POINT",first+10*M);s=event(s,"LINE_UP",first+11*M);s=event(s,"OFF",first+12*M);assert.equal(s.tails[0].airportId,null);assert.throws(()=>event(s,"ON",second-5*M,{airportId:1}));s=event(s,"ON",second-5*M,{airportId:2});s=event(s,"RUNWAY_VACATED",second-4*M);s=event(s,"IN",second+5*M,{airportId:2});assert.equal(s.tails[0].airportId,2);assert.ok(s.tails[0].tasks.every(t=>t.start>=second+5*M));assert.throws(()=>event(s,"OUT",second+6*M,{mode:"rollout"}));assert.equal(s.records["1:"+first].actual.IN,second+5*M);assert.deepEqual(restoreLifecycle(JSON.parse(JSON.stringify(s))),s);});
test("custom task offsets and cargo profile do not create passenger boarding",()=>{const profile=defaultGroundProfile("777f"),tasks=handlingTimeline(profile,first,day,day);assert.equal(tasks.some(t=>t.id==="board"),false);assert.equal(Math.max(...tasks.map(t=>t.end)),first);});
test("scripted milestones are replay-identical across chunks and JSON restore",()=>{const target=day+400*M,full=advanceProgressiveDay(init(),target);let s=init();for(let at=day+5*M;at<=target;at+=5*M)s=advanceProgressiveDay(restoreLifecycle(s),at);assert.deepEqual(s,full);assert.equal(progressiveDayReport(s).completed,2);assert.throws(()=>advanceLifecycle(s,day));});
test("both real airport schedule fixtures run progressive full day without fake clearances in plan",()=>{for(const [airport,runways,count] of [[a,[{le:"07",he:"25"}],108],[b,[{le:"08L",he:"26R"},{le:"08R",he:"26L"}],264]]){const scenario=createAirportDay(airport,runways,3,airport.icao),start=initProgressiveDay(scenario,DAY_START,DAY_END),end=advanceProgressiveDay(start,DAY_END),report=progressiveDayReport(end);assert.equal(report.planned,count);assert.ok(report.completed>0);assert.equal(report.blocked,0);assert.deepEqual(restoreLifecycle(end),end);assert.ok(Object.values(end.records).every(r=>!r.actual.IN||r.actual.IN>=r.actual.ON));}});

import {ACTUAL_TURNAROUND,actualTurnaroundTimeline} from "../src/progressiveLifecycle.js";
function arrive(s,at){
 s=event(s,"OUT",first,{mode:"pushback"});s=event(s,"PUSHBACK_COMPLETE",first+3*M);s=event(s,"HOLDING_POINT",first+10*M);s=event(s,"LINE_UP",first+11*M);s=event(s,"OFF",first+12*M);
 s=event(s,"ON",at-2*M,{airportId:2});s=event(s,"RUNWAY_VACATED",at-M);return event(s,"IN",at,{airportId:2});
}
test("actual on-block starts unloading immediately; long stop does not delay arrival service until boarding",()=>{
 const s={...init(),turnaroundMode:ACTUAL_TURNAROUND},at=first+30*M,done=arrive(s,at),r=done.records["2:"+second];
 assert.equal(r.turnaround.previousFlightKey,"1:"+first);assert.equal(r.turnaround.onBlockAt,at);
 assert.equal(done.tails[0].tasks.find(t=>t.id==="deboard").startedAt,at);
 assert.equal(done.tails[0].tasks.find(t=>t.id==="board").start,second-40*M);
 const idle=advanceLifecycle(done,at+30*M);assert.equal(idle.tails[0].phase,"Parked");
 assert.equal(idle.records["2:"+second].turnaround.tasks.find(t=>t.id==="clean").status,"complete");
 const ready=advanceLifecycle(idle,second);assert.equal(ready.tails[0].phase,"Ready for departure");
 assert.deepEqual(advanceLifecycle(restoreLifecycle(idle),second),ready);
 const departed=event(ready,"OUT",second,{mode:"pushback"});
 assert.equal(departed.records["2:"+second].turnaround.outAt,second);
 assert.equal(departed.records["2:"+second].turnaround.groundTimeMs,second-at);
 assert.equal(departed.records["1:"+first].actual.IN,at);
});
test("late IN delays the next departure by actual servicing time, no fake milestones",()=>{
 const at=second+5*M,s=arrive({...init(),turnaroundMode:ACTUAL_TURNAROUND},at);
 const r=s.records["2:"+second],readyAt=at+60*M;
 assert.equal(r.turnaround.plannedReadyAt,readyAt);assert.throws(()=>event(s,"OUT",readyAt-1,{mode:"rollout"}));
 const done=event(s,"OUT",readyAt,{mode:"rollout"});assert.equal(done.records["2:"+second].turnaround.departureDelayMs,65*M);assert.deepEqual(done.records["2:"+second].actual,{OUT:readyAt});
});
test("last arrival still unloads and cleans, without inventing a next flight",()=>{
 const one=createLifecycle(p,{...plan,rows:plan.rows.slice(0,1)},day);one.turnaroundMode=ACTUAL_TURNAROUND;
 const at=first+70*M,landed=arrive(one,at),key="1:"+first;
 assert.equal(landed.tails[0].flightKey,null);assert.equal(landed.tails[0].arrivalServiceKey,key);assert.equal(landed.tails[0].phase,"Ground handling");
 assert.equal(landed.records[key].arrivalService.tasks.find(t=>t.id==="deboard").startedAt,at);
 const done=advanceLifecycle(restoreLifecycle(landed),at+60*M);
 assert.equal(done.tails[0].phase,"Parked");assert.equal(done.tails[0].arrivalServiceKey,undefined);assert.equal(done.records[key].arrivalService.status,"complete");assert.equal(Object.keys(done.records).length,1);assert.deepEqual(restoreLifecycle(done),done);
});
test("cargo turnaround never creates passenger tasks",()=>{
 const t=actualTurnaroundTimeline(defaultGroundProfile("777f"),second,first);
 assert.equal(t.some(x=>["deboard","board","clean","catering"].includes(x.id)),false);assert.equal(t.find(x=>x.id==="unload").start,first);
});

test("arrived stand remains occupied until next actual OUT, then historical reservation is released",()=>{
 const at=first+30*M,s=arrive({...init(),turnaroundMode:ACTUAL_TURNAROUND},at);
 const inbound=s.records["1:"+first],parked={id:"way/1",label:"G1",position:{lat:b.lat,lng:b.lng},heading:90};
 s.parkedStands={1:parked};inbound.arrivalStand={status:"Occupied",stand:parked,occupiedAt:at};
 const ready=advanceLifecycle(s,second);assert.equal(ready.records["1:"+first].arrivalStand.status,"Occupied");assert.equal(ready.parkedStands[1].id,parked.id);
 const departed=event(ready,"OUT",second,{mode:"pushback"}),incoming=departed.records["1:"+first],next=departed.records["2:"+second];
 assert.equal(incoming.arrivalStand.status,"Released");assert.equal(incoming.arrivalStand.releasedAt,second);
 assert.equal(next.departureStand.id,parked.id);assert.equal(next.departureStand.releasedAt,second);assert.equal(departed.parkedStands[1],undefined);
 assert.equal(incoming.actual.IN,at);assert.equal(next.actual.OFF,undefined);assert.deepEqual(restoreLifecycle(departed),departed);
});

test("owned live lifecycle reuses detached historical payloads without changing public snapshots or events",()=>{
 const original=init();
 for(let i=0;i<1000;i++)original.records["old:"+i]={status:"complete",actual:{OUT:0,OFF:0,ON:0,IN:0},groundPreview:{stage:"On-block",history:Array.from({length:20},(_,n)=>({n,pose:{lat:1,lng:2}}))}};
 original.records["occupied"]={status:"complete",actual:{IN:0},arrivalStand:{status:"Occupied",stand:{id:"G1"}}};
 original.records["cleanup"]={status:"complete",actual:{IN:0},arrivalService:{status:"active"}};
 const before=JSON.stringify(original),owned=JSON.parse(before),transitions=createOwnedLifecycleTransitions(owned);
 let actual=transitions.advance(owned,first),expected=advanceLifecycle(original,first);
 assert.deepEqual(actual,expected);
 assert.deepEqual(Object.keys(actual.records),Object.keys(expected.records));
 assert.equal(actual.records["old:0"],owned.records["old:0"]);
 assert.notEqual(expected.records["old:0"],original.records["old:0"]);
 assert.notEqual(actual.records["occupied"],owned.records["occupied"]);
 assert.notEqual(actual.records["cleanup"],owned.records["cleanup"]);
 assert.notEqual(actual.tails[0],owned.tails[0]);
 for(const [kind,at,extra] of [["OUT",first,{mode:"pushback"}],["PUSHBACK_COMPLETE",first+3*M,{}],["HOLDING_POINT",first+10*M,{}],["LINE_UP",first+11*M,{}],["OFF",first+12*M,{}],["ON",first+28*M,{airportId:2}],["RUNWAY_VACATED",first+29*M,{}],["IN",first+30*M,{airportId:2}]]){
  actual=transitions.apply(actual,{kind,at,tailId:1,flightKey:actual.tails[0].flightKey,...extra});
  expected=event(expected,kind,at,extra);
  assert.deepEqual(actual,expected);
  assert.equal(actual.records["old:0"],owned.records["old:0"]);
 }
 assert.equal(JSON.stringify(original),before);
 assert.equal(JSON.stringify(owned),before);
});
test("owned live lifecycle preserves incoming stand release and terminal service references",()=>{
 const at=first+30*M,s=arrive({...init(),turnaroundMode:ACTUAL_TURNAROUND},at);
 const key="1:"+first,parked={id:"way/1",label:"G1",position:{lat:b.lat,lng:b.lng},heading:90};
 s.parkedStands={1:parked};s.records[key].arrivalStand={status:"Occupied",stand:parked,occupiedAt:at};
 const owned=JSON.parse(JSON.stringify(s)),transitions=createOwnedLifecycleTransitions(owned);
 const ready=transitions.advance(owned,second),out=transitions.apply(ready,{kind:"OUT",at:second,tailId:1,flightKey:ready.tails[0].flightKey,mode:"pushback"});
 assert.deepEqual(out,event(advanceLifecycle(s,second),"OUT",second,{mode:"pushback"}));
 assert.equal(out.records[key].arrivalStand.status,"Released");
 assert.equal(owned.records[key].arrivalStand.status,"Occupied");
 const one=createLifecycle(p,{...plan,rows:plan.rows.slice(0,1)},day);one.turnaroundMode=ACTUAL_TURNAROUND;
 const landed=arrive(one,at),privateLanded=JSON.parse(JSON.stringify(landed)),cleanup=createOwnedLifecycleTransitions(privateLanded);
 const finished=cleanup.advance(privateLanded,at+60*M);
 assert.deepEqual(finished,advanceLifecycle(landed,at+60*M));
 assert.equal(finished.records[key].arrivalService.status,"complete");
 assert.equal(privateLanded.records[key].arrivalService.status,"active");
});

test("owned transitions detach upcoming duties and retain exact replay across six linked rotations",()=>{
 const rows=Array.from({length:6},(_,i)=>({routeId:i+1,number:String(101+i),aircraftId:1,originId:i%2?2:1,destinationId:i%2?1:2,scheduled:first+i*180*M,estimatedArrival:first+i*180*M+60*M}));
 const original=createLifecycle(p,{...plan,rows,to:day+2*86400000},day);original.turnaroundMode=ACTUAL_TURNAROUND;
 const snapshot=JSON.stringify(original),owned=JSON.parse(snapshot),transitions=createOwnedLifecycleTransitions(owned);
 let actual=owned,expected=original;
 const fourth="4:"+rows[3].scheduled;
 actual=transitions.advance(actual,first);expected=advanceLifecycle(expected,first);
 assert.equal(actual.records[fourth],owned.records[fourth]);assert.deepEqual(actual,expected);
 for(const [i,row] of rows.entries()){
  const at=row.scheduled;
  for(const [kind,time,extra] of [["OUT",at,{mode:"pushback"}],["PUSHBACK_COMPLETE",at+3*M,{}],["HOLDING_POINT",at+10*M,{}],["LINE_UP",at+11*M,{}],["OFF",at+12*M,{}],["ON",at+58*M,{airportId:row.destinationId}],["RUNWAY_VACATED",at+59*M,{}],["IN",at+60*M,{airportId:row.destinationId}]]){
   actual=transitions.apply(actual,{kind,at:time,tailId:1,flightKey:actual.tails[0].flightKey,...extra});
   expected=event(expected,kind,time,extra);
   assert.deepEqual(actual,expected);
   assert.equal(JSON.stringify(owned),snapshot);
  }
  if(i===1)assert.notEqual(actual.records[fourth],owned.records[fourth]);
 }
 assert.equal(Object.values(actual.records).filter(r=>r.actual.IN!=null).length,6);
 assert.deepEqual(restoreLifecycle(actual),actual);
});
