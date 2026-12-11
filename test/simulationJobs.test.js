import test from "node:test";
import assert from "node:assert/strict";
import {createState,transition} from "../src/clockCore.js";
import {runSimulationJob,groundDelta,applyGroundDelta,rememberGround} from "../src/simulationJobs.js";
import {createSimulationQueue} from "../src/simulationQueue.js";
import {preparedSaveRecord,validateState} from "../src/storage.js";
import {getAircraft} from "../src/aircraft.js";
import {purchaseLiveries} from "../src/fleet.js";
import {startDispatch,advanceDispatch,dispatchView} from "../src/dispatcher.js";
const time=Date.UTC(2026,11,7,6),MIN=60000,DAY=86400000;
const a={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"UTC"};
const b={...a,id:2,ident:"EDDF",icao:"EDDF",iata:"FRA",name:"Frankfurt",lat:50,lng:8};
const route=(id,origin,destination,departure,extra={})=>({id,origin,destination,flightNumber:String(id),departure,days:[0,1,2,3,4,5,6],modelIds:["a320-200"],blockMinutes:60,enabled:true,timeBasis:"utc",motionMode:"legacy",...extra});
const env={speedBasedDefault:true,stands:{},ground:{},runways:{},winds:{},wall:time};
function airline(){
 let s=createState(time);
 for(const action of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])s=transition(s,action,time,env);
 s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},time,env);
 s=transition(s,{type:"selectDraftHomebase",homebase:a},time,env);
 s=transition(s,{type:"foundAirline"},time,env);
 const model=getAircraft("a320-200"),livery=purchaseLiveries(model,"DLH")[0].id;
 s=transition(s,{type:"purchaseAircraft",modelId:model.id,registration:"D-AAAA",liveryId:livery},time,env);
 s=transition(s,{type:"saveSchedule",route:{...route(1,a,b,"07:00"),id:undefined}},time,env);
 return transition(s,{type:"syncDispatcher"},time,env);
}
test("simulation action matches the pure game transition and forecasts never alter the snapshot",()=>{
 const s=airline(),wall=time+30*MIN,job={type:"action",state:s,action:{type:"syncDispatcher"},wall};
 const original=JSON.stringify(s),next=runSimulationJob(job,env);
 assert.deepEqual(next,transition(s,job.action,wall,env));
 assert.equal(JSON.stringify(s),original);
 const snapshot=JSON.stringify(next),result=runSimulationJob({type:"forecast",profile:next.airlineProfile,now:wall,full:true},env);
 assert.equal(result.preparation[0].aircraftId,1);
 assert.ok(result.forecast.length>0);
 assert.equal(JSON.stringify(next),snapshot);
 const later=runSimulationJob({...job,state:next,wall:time+60*MIN},env);
 assert.equal(later.airlineProfile.dispatch.flights.length,1);
 assert.equal(dispatchView(later.airlineProfile,time+60*MIN,later.airlineProfile.dispatch).tails[0].status,"En route");
});
test("prepared saves reject stale and invalid revisions, sync does not create history",()=>{
 const s=airline(),record={schema:1,state:s,history:[createState(time)]};
 const sync=runSimulationJob({type:"action",state:s,action:{type:"syncDispatcher"},wall:time+60*MIN},env);
 const committed=preparedSaveRecord(record,sync,s.revision,"syncDispatcher");
 assert.deepEqual(committed.state,validateState(sync));assert.equal(committed.history,record.history);
 assert.throws(()=>preparedSaveRecord(committed,sync,s.revision,"syncDispatcher"),/Save changed/);
 assert.throws(()=>preparedSaveRecord(record,{...sync,revision:s.revision+2},s.revision,"syncDispatcher"),/Invalid prepared save revision/);
 const action={type:"developer"},next=runSimulationJob({type:"action",state:sync,action,wall:time+60*MIN},env);
 const edited=preparedSaveRecord(committed,next,sync.revision,action.type);
 assert.equal(edited.history[0],committed.state);assert.equal(edited.state.paused,true);
});
test("ground package delta keeps worker cache identity and removes stale packages",()=>{
 const local=new Map(),remote=new Map(),one={features:[],graph:{}},two={features:[1],graph:{}},replacement={features:[2],graph:{}};
 const first={1:one,2:two},initial=groundDelta(local,first);
 assert.deepEqual(Object.keys(initial.patch),["1","2"]);
 const cloned=structuredClone(initial),applied=applyGroundDelta(remote,cloned);
 rememberGround(local,first);
 const unchanged=groundDelta(local,first);
 assert.deepEqual(unchanged.patch,{});
 assert.equal(applyGroundDelta(remote,unchanged)[1],applied[1]);
 const changed=groundDelta(local,{1:replacement});
 assert.deepEqual(Object.keys(changed.patch),["1"]);
 const updated=applyGroundDelta(remote,structuredClone(changed));
 assert.notEqual(updated[1],applied[1]);assert.equal(updated[2],undefined);assert.equal(remote.size,1);
});
test("latest-wins queue prioritizes real actions and bounds waiting jobs",()=>{
 const q=createSimulationQueue(2),rejected=[];
 const job=(key,priority,label)=>({key,priority,label,reject:e=>rejected.push([label,e.message])});
 q.add(job("forecast",10,"old"));q.add(job("forecast",10,"new"));q.add(job("action",100,"manual"));
 q.add(job("week",5,"excess"));
 assert.equal(q.size(),2);assert.equal(q.take().label,"manual");assert.equal(q.take().label,"new");assert.equal(q.take(),null);
 assert.deepEqual(rejected,[["old","Simulation request superseded"],["excess","Simulation queue full"]]);
});
test("20 aircraft and 40 schedules: seven-day batch and daily checkpoints agree",()=>{
 const fleet=Array.from({length:20},(_,i)=>({id:i+1,modelId:"a320-200",location:a,acquiredAt:time,registration:"D-"+String(i+1)}));
 const routes=fleet.flatMap((x,i)=>{const dest={...b,id:i+2,ident:"A"+(i+2),icao:"",iata:"",lng:8+i*.03};return [route(i*2+1,a,dest,"07:00"),route(i*2+2,dest,a,"11:00",{returnOfId:i*2+1})];});
 const p={airlineIcao:"DLH",homebase:a,fleet,routes},start=startDispatch(p,time);
 let daily=start;for(let i=1;i<=7;i++)daily=advanceDispatch(p,daily,time+i*DAY);
 const first=advanceDispatch(p,start,time+7*DAY);
 const whole=advanceDispatch(p,first,time+7*DAY);
 assert.deepEqual(daily,whole);assert.equal(whole.flights.length,280);assert.ok(whole.flights.every(f=>f.aircraftId!=null));
 assert.equal(new Set(whole.flights.map(f=>f.routeId+":"+f.scheduled)).size,280);
});

test("full waiting queue admits manual and automatic checkpoints before forecasts",()=>{
 const q=createSimulationQueue(2),rejected=[];
 const job=(key,priority,label)=>({key,priority,label,reject:e=>rejected.push([label,e.message])});
 q.add(job("near",30,"near"));q.add(job("week",5,"week"));
 q.add(job("sync",80,"sync"));q.add(job("edit",100,"edit"));
 q.add(job("forecast",10,"late forecast"));
 assert.equal(q.size(),2);assert.equal(q.take().label,"edit");assert.equal(q.take().label,"sync");assert.equal(q.take(),null);
 assert.deepEqual(rejected.map(x=>x[0]),["week","near","late forecast"]);
 assert.match(rejected[0][1],/superseded/);
});
test("100 aircraft and 200 schedules: daily rotations remain continuous and history stays bounded",()=>{
 const fleet=Array.from({length:100},(_,i)=>({id:i+1,modelId:"a320-200",location:a,acquiredAt:time,registration:"D-"+String(i+1)}));
 const routes=fleet.flatMap((x,i)=>{const dest={...b,id:i+2,ident:"A"+(i+2),icao:"",iata:"",lng:8+i*.01};return [route(i*2+1,a,dest,"07:00"),route(i*2+2,dest,a,"11:00",{returnOfId:i*2+1})];});
 const p={airlineIcao:"DLH",homebase:a,fleet,routes},start=startDispatch(p,time);
 let state=start;const seen=new Set(),last=new Map();
 for(let i=1;i<=7;i++){
  const before=state.cursor;state=advanceDispatch(p,state,time+i*DAY);
  assert.ok(state.flights.length<=500);const daily=state.flights.filter(f=>f.scheduled>before);
  assert.equal(daily.length,200);
  for(const f of daily){
   assert.ok(f.aircraftId!=null);const key=f.routeId+":"+f.scheduled;assert.ok(!seen.has(key));seen.add(key);
   const previous=last.get(f.aircraftId);if(previous){assert.equal(previous.destination.id,f.origin.id);assert.ok(previous.arrival<=f.departure);}
   last.set(f.aircraftId,f);
  }
  assert.ok(state.tails.every(t=>t.location.id===a.id));
 }
 assert.equal(seen.size,1400);
 const partial=advanceDispatch(p,start,time+7*DAY),whole=advanceDispatch(p,partial,time+7*DAY);
 assert.deepEqual(state,whole);
});

test("overdue sync defers only the optional assignment forecast, normal sync restores it",()=>{
 const s=airline(),e={...env,persistAssignments:true},wall=time+60*MIN;
 const job={type:"action",state:s,action:{type:"syncDispatcher"},wall};
 const replay=runSimulationJob(job,e);
 assert.deepEqual(replay,transition(s,job.action,wall,{...e,persistAssignments:false}));
 assert.equal(replay.airlineProfile.dispatch.flights.length,1);
 assert.equal(replay.airlineProfile.dispatch.assignmentPlan,undefined);
 const normal=runSimulationJob({...job,state:replay,wall:wall+MIN},e);
 assert.ok(normal.airlineProfile.dispatch.assignmentPlan);
 assert.deepEqual(normal.airlineProfile.dispatch.flights,replay.airlineProfile.dispatch.flights);
});

import {recordPerformance,performanceDiagnostics,automaticCheckpointDue} from "../src/performanceDiagnostics.js";
import {hasAnimatedMotion} from "../src/aircraftMotion.js";
test("automatic checkpoint cadence uses wall time, parked fleets need no frame update",()=>{
 assert.equal(automaticCheckpointDue(10000,10999),false);assert.equal(automaticCheckpointDue(10000,11000),true);
 const clock={running:true,towRunning:true};assert.equal(hasAnimatedMotion([{parked:true}],clock),false);assert.equal(hasAnimatedMotion([{towMotion:{}}],clock),true);assert.equal(hasAnimatedMotion([{motionFlight:{}}],clock),true);
});
test("performance timing ring is bounded and reports recent percentiles",()=>{for(let i=0;i<200;i++)recordPerformance("test-only",i);recordPerformance("test-only",NaN);assert.deepEqual(performanceDiagnostics()["test-only"],{samples:120,last:199,p95:193,max:199});});
