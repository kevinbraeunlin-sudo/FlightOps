import test from "node:test";import assert from "node:assert/strict";
import {planProgressiveRotations} from "../src/progressiveRotation.js";
import {startDispatch,departuresBetween} from "../src/dispatcher.js";
import {departuresBetween as materialize} from "../src/scheduledFlights.js";
const day=Date.UTC(2026,11,7),M=60000,D=86400000,a={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",zone:"UTC",lat:48.35,lng:11.78},b={id:2,ident:"EDDS",icao:"EDDS",iata:"STR",zone:"UTC",lat:48.69,lng:9.22};
const route=(id,origin,destination,departure,extra={})=>({id,origin,destination,departure,flightNumber:String(100+id),days:[0,1,2,3,4,5,6],timeBasis:"utc",modelIds:["a320neo"],blockMinutes:60,enabled:true,...extra});
const fleet=[{id:1,modelId:"a320neo",location:a,acquiredAt:day},{id:2,modelId:"a320neo",location:a,acquiredAt:day}];
const p={fleet,routes:[route(1,a,b,"06:00"),route(2,a,b,"06:00"),route(3,a,b,"06:01"),route(4,b,a,"09:00"),route(5,b,a,"09:00")]};
test("shared schedule materializer retains compatibility export",()=>{assert.equal(departuresBetween,materialize);assert.equal(materialize(p.routes,day-1,day+D-1).length,5);});
test("weekly plan is deterministic, read only, location/turnaround compatible, and contains no clearances",()=>{const d=startDispatch(p,day),before=JSON.stringify({p,d}),plan=planProgressiveRotations(p,d,day,day+7*D);assert.deepEqual(plan,planProgressiveRotations(p,d,day,day+7*D));assert.equal(plan.rows.length,35);assert.deepEqual(plan.rows.slice(0,5).map(r=>r.aircraftId),[1,2,null,1,2]);for(const a of fleet){const rows=plan.rows.filter(r=>r.aircraftId===a.id);for(let i=1;i<rows.length;i++){assert.equal(rows[i-1].destinationId,rows[i].originId);assert.ok(rows[i-1].estimatedReady<=rows[i].scheduled);}}assert.ok(plan.rows.every(r=>!("groundDeparture" in r)&&!("runwayPlan" in r)&&!("departure" in r)));assert.equal(JSON.stringify({p,d}),before);});
test("preserves valid previous assignment, fixed lab assignment and actual occupied tail",()=>{const d=startDispatch(p,day),old=planProgressiveRotations(p,d,day,day+D).rows;const swapped=old.map(r=>({...r,aircraftId:r.aircraftId===1?2:r.aircraftId===2?1:null}));assert.equal(planProgressiveRotations(p,d,day,day+D,{previous:swapped}).rows[0].aircraftId,2);assert.equal(planProgressiveRotations(p,d,day,day+D,{fixedAssignments:{1:2}}).rows[0].aircraftId,2);const active={...d,tails:[{...d.tails[0],location:b,readyAt:day+12*60*M,last:{routeId:99,scheduled:day-1,aircraftId:1,arrival:day+11*60*M}},d.tails[1]]};assert.deepEqual(planProgressiveRotations(p,active,day,day+D).rows.slice(0,3).map(r=>r.aircraftId),[2,null,null]);});

test("POE planning reserves three A320neo for restricted flights when a flexible route can use a widebody",()=>{
 const models=["a320neo","a320neo","a320neo","747-8","787-9"];
 const profile={fleet:models.map((modelId,i)=>({...fleet[0],id:i+1,modelId})),routes:[
  route(1,a,b,"06:00",{modelIds:models.filter((id,i)=>models.indexOf(id)===i)}),
  ...[2,3,4].map((id,i)=>route(id,a,b,"06:"+String(i*5+5).padStart(2,"0")))
 ]};
 const plan=planProgressiveRotations(profile,null,day,day+D);
 assert.ok([4,5].includes(plan.rows[0].aircraftId));
 assert.deepEqual(plan.rows.slice(1).map(r=>r.aircraftId).sort(),[1,2,3]);
 assert.deepEqual(plan,planProgressiveRotations(profile,null,day,day+D));
});

import {repairFutureUnassigned} from "../src/rollingAirlineTrial.js";
import {createLifecycle,ACTUAL_TURNAROUND} from "../src/progressiveLifecycle.js";
test("late incoming aircraft supplies a delayed return without double-booking or changing STD",()=>{
 const profile={fleet:[fleet[0]],routes:[route(1,a,b,"06:00"),route(2,b,a,"07:30",{returnOfId:1}),route(3,a,b,"10:00"),route(4,b,a,"10:05")]};
 const plan=planProgressiveRotations(profile,null,day,day+D,{allowProjectedDelay:true});
 assert.deepEqual(plan.rows.map(r=>r.aircraftId),[1,1,1,1]);
 assert.equal(plan.rows[1].scheduled,day+450*M);
 assert.equal(plan.rows[1].estimatedDeparture,day+480*M);
 assert.equal(plan.rows[1].plannedPredecessorKey,"1:"+(day+360*M));
 assert.ok(plan.rows[2].estimatedDeparture>=plan.rows[1].estimatedReady);
 assert.ok(plan.rows[3].estimatedDeparture>=plan.rows[2].estimatedReady);
 assert.equal(planProgressiveRotations(profile,null,day,day+D).rows[1].aircraftId,null);
});
test("on-time aircraft wins over late incoming, and no arrival is fabricated",()=>{
 const profile={fleet:[fleet[0],{...fleet[1],location:b}],routes:[route(1,a,b,"06:00"),route(2,b,a,"07:30",{returnOfId:1}),route(3,b,a,"07:31")]};
 const plan=planProgressiveRotations(profile,null,day,day+D,{allowProjectedDelay:true});
 assert.deepEqual(plan.rows.map(r=>r.aircraftId),[1,2,1]);
 assert.equal(plan.rows[1].estimatedDeparture,plan.rows[1].scheduled);
 assert.ok(plan.rows[2].estimatedDeparture>=plan.rows[0].estimatedReady);
 assert.ok(plan.rows.every(r=>!r.actual));
});
test("upgrade can append a missing future connection without modifying actual history or existing duty",()=>{
 const profile={fleet:[fleet[0]],routes:[route(1,a,b,"06:00"),route(2,b,a,"07:30",{returnOfId:1})]};
 const plan=planProgressiveRotations(profile,null,day,day+D),lifecycle=createLifecycle(profile,plan,day);lifecycle.turnaroundMode=ACTUAL_TURNAROUND;
 const runtime={scenario:{profile,from:day,to:day+D},lifecycle},before=JSON.stringify(runtime),fixed=repairFutureUnassigned(runtime);
 assert.equal(fixed.lifecycle.records["2:"+(day+450*M)].aircraftId,1);
 assert.equal(fixed.lifecycle.tails[0].duties.length,2);
 assert.deepEqual(fixed.lifecycle.records["1:"+(day+360*M)],lifecycle.records["1:"+(day+360*M)]);
 assert.equal(JSON.stringify(runtime),before);
 assert.equal(repairFutureUnassigned(fixed),fixed);
});

test("hub returns use their exact dated outbound tail even with another ready tail at the spoke",()=>{
 const profile={homebase:a,operationsMode:"hub",fleet:[{...fleet[0]},{...fleet[1],location:b}],routes:[route(1,a,b,"06:00"),route(2,b,a,"08:00",{returnOfId:1})]};
 const plan=planProgressiveRotations(profile,null,day,day+D,{strictHub:true,allowProjectedDelay:true});
 assert.deepEqual(plan.rows.map(r=>r.aircraftId),[1,1]);
 assert.equal(plan.rows[1].hubOutboundKey,"1:"+(day+360*M));
 assert.equal(plan.rows[0].hubReturnKey,"2:"+(day+480*M));
});
test("separate hub rotations to one spoke keep both dated returns distinct",()=>{
 const profile={homebase:a,operationsMode:"hub",fleet,routes:[route(1,a,b,"06:00"),route(2,a,b,"06:30"),route(3,b,a,"08:30",{returnOfId:1}),route(4,b,a,"09:00",{returnOfId:2})]};
 const plan=planProgressiveRotations(profile,null,day,day+D,{strictHub:true,allowProjectedDelay:true});
 assert.deepEqual(plan.rows.map(r=>r.aircraftId),[1,2,1,2]);
});
test("linked return across horizon remains with its late incoming tail",()=>{
 const profile={homebase:a,operationsMode:"hub",fleet:[fleet[0]],routes:[route(1,a,b,"23:00"),route(2,b,a,"01:00",{returnOfId:1})]};
 const first=planProgressiveRotations(profile,null,day,day+D,{strictHub:true,allowProjectedDelay:true});
 assert.equal(first.rows.find(r=>r.routeId===1).aircraftId,1);
 assert.equal(first.rows.find(r=>r.routeId===2).aircraftId,null);
 const next=planProgressiveRotations(profile,null,day+D,day+2*D,{strictHub:true,allowProjectedDelay:true,projectedTails:[{id:1,airportId:b.id,readyAt:day+D+10*60*M,previousRoute:1,previousScheduled:day+23*60*M}]});
 assert.equal(next.rows[0].aircraftId,1);assert.equal(next.rows[0].estimatedDeparture,day+D+10*60*M);
});

test("required weekday type is strict and linked return inherits outbound weekday",()=>{const profile={homebase:a,operationsMode:"hub",fleet:[fleet[0]],routes:[route(1,a,b,"23:00",{modelIds:["a320neo","a321neo"],weekdayTypes:{0:"a321neo",1:"a320neo"}}),route(2,b,a,"01:00",{returnOfId:1,modelIds:["a320neo","a321neo"]})]};const plan=planProgressiveRotations(profile,null,day,day+2*D,{strictHub:true,allowProjectedDelay:true});const out=plan.rows.find(r=>r.routeId===1&&r.scheduled<day+D);assert.equal(out.aircraftId,null);assert.equal(out.requiredModelId,"a321neo");const ret=plan.rows.find(r=>r.routeId===2&&r.scheduled>=day+D);assert.equal(ret.aircraftId,null);assert.equal(ret.requiredModelId,"a321neo");});
