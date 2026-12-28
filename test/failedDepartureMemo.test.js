import test from "node:test";
import assert from "node:assert/strict";
import {createFailedDepartureMemo} from "../src/failedDepartureMemo.js";
const runway={ident:"05R",threshold:{lat:19.4,lng:-99.1},opposite:{lat:19.43,lng:-99.08},wind:{direction:60,speedKt:4,gustKt:null,observedAt:1000,raw:"FROZEN SIMULATION WIND"}};
test("four identical rejected geometric retries do one search inside a checkpoint",()=>{
 const memo=createFailedDepartureMemo(),data={},inputs=[4731,"787-9",{id:"way/514065005"},3186,{}];let calls=0;
 for(let i=0;i<4;i++)assert.equal(memo(data,"verified",inputs,{...runway,wind:{...runway.wind,observedAt:i*900000}},()=>{calls++;return null;}),null);
 assert.equal(calls,1);
 assert.equal(memo(data,"base",inputs,runway,()=>{calls++;return null;}),null);assert.equal(calls,2);
});
test("changes to geometry, runway, wind, stand, profile and checkpoint recompute",()=>{
 const memo=createFailedDepartureMemo(),data={},inputs=[4731,"787-9",{id:"way/514065005"},3186,{}];let calls=0;const compute=()=>{calls++;return null;};
 memo(data,"base",inputs,runway,compute);
 memo({}, "base",inputs,runway,compute);
 memo(data,"base",inputs,{...runway,ident:"05L"},compute);
 memo(data,"base",inputs,{...runway,wind:{...runway.wind,speedKt:8}},compute);
 memo(data,"base",[...inputs.slice(0,2),{id:"way/other"},...inputs.slice(3)],runway,compute);
 memo(data,"base",[...inputs.slice(0,4),{changed:true}],runway,compute);
 createFailedDepartureMemo()(data,"base",inputs,runway,compute);
 assert.equal(calls,7);
});
test("success and exceptions are never cached; failures are bounded",()=>{
 const memo=createFailedDepartureMemo(1),data={},inputs=[1];let calls=0;
 for(let i=0;i<2;i++)assert.deepEqual(memo(data,"base",inputs,runway,()=>({at:++calls})),{at:calls});
 for(let i=0;i<2;i++)assert.throws(()=>memo(data,"verified",inputs,runway,()=>{calls++;throw Error("failure");}),/failure/);
 const reject=()=>{calls++;return null;};memo(data,"base",[2],runway,reject);memo(data,"base",[3],runway,reject);memo(data,"base",[2],runway,reject);assert.equal(calls,7);
});

test("live non-frozen weather timestamps are not normalized",()=>{
 const memo=createFailedDepartureMemo(),data={},inputs=[1];let calls=0;
 for(const observedAt of [1,2])memo(data,"base",inputs,{...runway,wind:{...runway.wind,raw:"METAR",observedAt}},()=>{calls++;return null;});
 assert.equal(calls,2);
});
