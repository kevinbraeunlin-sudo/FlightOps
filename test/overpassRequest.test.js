import test from "node:test";
import assert from "node:assert/strict";
import {fetchInfrastructure,overpassDecision} from "../src/overpassRequest.js";
const a={id:1,lat:50,lng:8,type:"large_airport"};
const response=(status,header=null,body={elements:[]})=>({ok:status===200,status,headers:{get:k=>k==="retry-after"?header:null},text:async()=>JSON.stringify(body)});
test("502 falls back once and reports successful provider",async()=>{const calls=[];const data=await fetchInfrastructure(a,{fetcher:async url=>{calls.push(url);return response(calls.length===1?502:200);},delay:async()=>{}});assert.equal(calls.length,2);assert.equal(data.provider,"overpass-api.de");});
test("429 and 406 do not fail over",async()=>{for(const status of [429,406]){let calls=0;await assert.rejects(()=>fetchInfrastructure(a,{fetcher:async()=>{calls++;return response(status,"180");},delay:async()=>{}}),e=>e.cooldownMs>=180000);assert.equal(calls,1);}});
test("retry-after is respected on 503",()=>{const d=overpassDecision(503,"120");assert.equal(d.fallback,false);assert.equal(d.cooldownMs,120000);});
test("two failed providers stop",async()=>{let calls=0;await assert.rejects(()=>fetchInfrastructure(a,{fetcher:async()=>{calls++;return response(502);},delay:async()=>{}}));assert.equal(calls,2);});
test("incomplete responses are not cached or retried as success",async()=>{let calls=0;await assert.rejects(()=>fetchInfrastructure(a,{fetcher:async()=>{calls++;return response(200,null,{elements:[],remark:"timeout"});},delay:async()=>{}}));assert.equal(calls,1);});

test("server runtime timeout respects cooldown and does not trigger a retry storm",async()=>{let calls=0;await assert.rejects(()=>fetchInfrastructure(a,{fetcher:async()=>{calls++;return response(200,null,{elements:[],remark:"runtime error: Query timed out"});},delay:async()=>{}}),e=>e.cooldownMs>=120000);assert.equal(calls,1);});
