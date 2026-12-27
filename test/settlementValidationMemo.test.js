import test from "node:test";
import assert from "node:assert/strict";
import {createSettlementValidationMemo} from "../src/settlementValidationMemo.js";
const classes={economy:100,premium:0,business:10,first:0},model={id:"777-300er"};
const row=()=>({routeId:1,scheduled:1000,actual:{OUT:1000,OFF:2000,ON:3000,IN:4000},booking:{transported:{...classes}},fares:{economy:100,premium:200,business:400,first:800},settlementBasis:{version:1,modelId:model.id,mtowKg:351534,distanceNm:400},settlement:{version:1,at:4000,revenue:14000,costs:{fuel:100,airport:200,handling:300,operations:400},fuelKg:100,net:13000}});
test("same validated financial inputs reuse calculation even across structured clones",()=>{
 const memo=createSettlementValidationMemo(),r=row();let calls=0;
 const validate=()=>{calls++;return r.settlement;};
 memo(r,model,0,validate);const copy=structuredClone(r);
 assert.equal(memo(copy,model,0,validate),copy.settlement);assert.equal(calls,1);
});
test("every material financial input change requires full validation, including in-place mutation",()=>{
 for(const mutate of [r=>r.actual.IN++,r=>r.fares.economy++,r=>r.booking.transported.economy++,r=>r.settlementBasis.mtowKg++,r=>r.settlementBasis.distanceNm++,r=>r.settlement.costs.fuel++,r=>r.settlement.net++,r=>r.settlement.at++,r=>r.settlement.fuelKg++,r=>r.settlement.revenue++]){
  const memo=createSettlementValidationMemo(),r=row();memo(r,model,0,()=>r.settlement);mutate(r);
  assert.throws(()=>memo(r,model,0,()=>{throw Error("corrupt ledger");}),/corrupt ledger/);
 }
 const memo=createSettlementValidationMemo(),r=row();memo(r,model,0,()=>r.settlement);
 for(const [m,since] of [[{id:"a320neo"},0],[model,1001]])assert.throws(()=>memo(r,m,since,()=>{throw Error("validate changed context");}),/validate changed context/);
});
test("failed validation, legacy records and exotic shapes never become verified entries",()=>{
 const memo=createSettlementValidationMemo(),r=row();let calls=0;
 assert.throws(()=>memo(r,model,0,()=>{throw Error("invalid");}),/invalid/);
 memo(r,model,0,()=>{calls++;return r.settlement;});assert.equal(calls,1);
 for(const mutate of [r=>delete r.settlementBasis,r=>r.booking.transported.other=1,r=>r.settlement.costs.fuel=NaN,r=>r.actual.EXTRA=1,r=>Object.defineProperty(r.fares,"economy",{get:()=>100,enumerable:true})]){
  const bad=row();mutate(bad);assert.throws(()=>memo(bad,model,0,()=>{throw Error("full validation");}),/full validation/);
 }
});
test("memo stays bounded and evicted entries are checked again",()=>{
 const memo=createSettlementValidationMemo(1),a=row(),b={...row(),scheduled:2000};let calls=0;
 const validate=()=>{calls++;return a.settlement;};memo(a,model,0,validate);memo(b,model,0,validate);memo(a,model,0,validate);assert.equal(calls,3);
});
