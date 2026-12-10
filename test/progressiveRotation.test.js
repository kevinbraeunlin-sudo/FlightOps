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
