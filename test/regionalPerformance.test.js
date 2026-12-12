import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft} from "../src/aircraft.js";
import {performanceProfile,cruisePredictions,planAtLevel,validateMotionProfile,tasToCas,PERFORMANCE_VERSION} from "../src/flightPerformance.js";
import {offset} from "../src/runwayPlanning.js";
const a={id:1,lat:48.35,lng:11.78,elevationFt:0},b={id:2,lat:53.63,lng:9.99,elevationFt:0};
const rw=p=>({ident:"09",threshold:p,opposite:offset(p,90,2),heading:90,lengthFt:12152});
const rp={departure:rw(a),arrival:rw(b)};
test("all CRJ variants have an independent operational profile",()=>{
 for(const id of ["crj-200","crj-700","crj-900","crj-1000"]){
  const m=getAircraft(id),p=performanceProfile(id);
  assert.ok(m.mtowKg>20000&&p.ceilingFt===41000&&p.cruiseMach>=.74);
  assert.ok(cruisePredictions(a,b,id,rp).length);
 }
});
test("Dash 8 v5 uses model-specific takeoff, cruise and approach while v4 replay stays available",()=>{
 for(const id of ["dash-8-100","dash-8-200","dash-8-300","dash-8-q400"]){
  const p=performanceProfile(id),plan=cruisePredictions(a,b,id,rp)[0];
  assert.ok(plan&&plan.cruiseFt<=25000);
  assert.equal(plan.segments.find(s=>s.phase==="Takeoff").v1,p.rotationKt);
  assert.ok(plan.segments.filter(s=>s.phase==="Cruise").every(s=>s.v0<=p.cruiseTasKt+1e-8));
  assert.ok(Math.abs(tasToCas(plan.segments.find(s=>s.phase==="Downwind").v0,4200)-p.downwindIAS)<.001);
  assert.equal(performanceProfile(id,4).turboprop,undefined);
  const old=planAtLevel(a,b,id,rp,16000,4);
  assert.ok(old);assert.equal(old.segments.find(s=>s.phase==="Takeoff").v1,145);
  for(const [version,motion] of [[4,old],[PERFORMANCE_VERSION,plan]]){
   const f={origin:a,destination:b,runwayPlan:rp,departure:0,arrival:motion.durationMs};
   const saved={version,modelId:id,cruiseFt:motion.cruiseFt};
   assert.deepEqual(validateMotionProfile(saved,f),saved);
  }
 }
});
