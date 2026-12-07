import test from "node:test";import assert from "node:assert/strict";
import {taxiDynamics,estimatedMassTaxiDynamics,validateTaxiDynamicsVersion} from "../src/taxiDynamics.js";
import {buildSmoothGroundPlan} from "../src/smoothGroundMotion.js";
import {buildGroundPlan,groundDeparturePosition,validateGroundDeparture,withTaxiControl} from "../src/groundMovement.js";
const points=[{lat:0,lng:0},{lat:0,lng:.012},{lat:0,lng:.020}],models=["a318-100","a320neo","a321neo","a350-900","a380-800"];
test("type-specific taxi kinetics differ, respect caps and preserve speed continuity",()=>{
 let last=0;
 for(const id of models){
  const k=taxiDynamics(id,1),p=buildSmoothGroundPlan(points,25,id,false,"forward",1,1);
  assert.ok(p.durationMs>last);last=p.durationMs;
  for(let i=0;i<p.segments.length;i++){const s=p.segments[i],a=(s.v1-s.v0)/s.seconds;
   assert.ok(a<=k.acceleration+1e-8&&a>=-k.deceleration-1e-8);
   assert.ok(Math.max(s.v0,s.v1)<=k.straightKt*.514444+1e-8);
   if(i)assert.ok(Math.abs(s.v0-p.segments[i-1].v1)<1e-8);
  }
  assert.equal(p.segments[0].v0,0);assert.equal(p.segments.at(-1).v1,0);
 }
});
test("legacy profiles unchanged; versioned controlled flight round trips; reverse tug independent",()=>{
 const modelId="a350-900",departure={mode:"rollout"},legacy=buildGroundPlan(points,25,4,modelId,departure),modern=buildGroundPlan(points,25,4,modelId,departure,1);
 assert.ok(modern.durationMs>legacy.durationMs);
 const oldReverse=buildSmoothGroundPlan(points,25,modelId,false,"reverse"),newReverse=buildSmoothGroundPlan(points,25,modelId,false,"reverse",1,1);assert.deepEqual(oldReverse,newReverse);
 const g=withTaxiControl({version:4,dynamicsVersion:1,modelId,standId:"node/1",points,speedKt:25,departure,durationMs:modern.durationMs},85);
 const f={departure:100000,origin:{elevationFt:0},gates:{departure:{id:g.standId,position:points[0]}},runwayPlan:{departure:{ident:"09",threshold:points.at(-1)}},motionProfile:{modelId},groundDeparture:g};
 assert.deepEqual(validateGroundDeparture(JSON.parse(JSON.stringify(g)),f),g);
 assert.ok(groundDeparturePosition(f,f.departure+g.durationMs).groundSpeedKt<.002);
 assert.throws(()=>validateGroundDeparture({...g,dynamicsVersion:2},f));
});
test("future mass adapter is bounded and heavier loading reduces provisional acceleration",()=>{
 const light=estimatedMassTaxiDynamics("a350-900",180000,210000),heavy=estimatedMassTaxiDynamics("a350-900",260000,210000);
 assert.ok(light.acceleration>heavy.acceleration&&light.deceleration>heavy.deceleration);
 assert.equal(heavy.straightKt,light.straightKt);assert.throws(()=>estimatedMassTaxiDynamics("a350-900",300000,210000));
 assert.equal(validateTaxiDynamicsVersion(undefined,"a350-900"),0);assert.throws(()=>validateTaxiDynamicsVersion(99,"a350-900"));
});
