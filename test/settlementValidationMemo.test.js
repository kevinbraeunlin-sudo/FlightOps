import test from "node:test";
import assert from "node:assert/strict";
import {createLegacySettlementWeightMemo} from "../src/settlementValidationMemo.js";
test("historic cost-basis search reuses a successful weight but recomputes current settlement",()=>{
 const find=createLegacySettlementWeightMemo(),key="flight",weights=[];
 const matches=w=>{weights.push(w);return w===82317;};
 assert.ok(find(key,82200,82425,matches));assert.equal(weights.length,118);weights.length=0;
 assert.ok(find(key,82200,82425,matches));assert.deepEqual(weights,[82317]);
});
test("a changed or corrupted ledger cannot pass through a remembered weight",()=>{
 const find=createLegacySettlementWeightMemo(),key="flight";let calls=0;
 assert.ok(find(key,82200,82425,w=>w===82317));
 assert.equal(find(key,82200,82425,()=>{calls++;return false;}),false);assert.equal(calls,226);
 assert.ok(find(key,82200,82425,w=>w===82400));
 assert.ok(find(key,82200,82425,w=>w===82400));
});
test("hints outside the current legal search range never get used",()=>{
 const find=createLegacySettlementWeightMemo(),key="flight",weights=[];
 assert.ok(find(key,82200,82425,w=>w===82317));
 assert.equal(find(key,82400,82410,w=>{weights.push(w);return false;}),false);
 assert.deepEqual(weights,Array.from({length:11},(_,i)=>82400+i));
 assert.equal(find(key,0,500,()=>{throw Error("unbounded search");}),false);
});
test("bounded hint cache evicts old values and never caches failed validation",()=>{
 const find=createLegacySettlementWeightMemo(1);let calls=0;
 assert.ok(find("a",1,20,w=>w===20));assert.ok(find("b",1,20,w=>w===20));
 assert.ok(find("a",1,20,w=>{calls++;return w===20;}));assert.equal(calls,20);
 assert.throws(()=>find("c",1,20,()=>{throw Error("validation failed");}),/validation failed/);
 calls=0;assert.ok(find("c",1,20,w=>{calls++;return w===20;}));assert.equal(calls,20);
});
