import test from "node:test";
import assert from "node:assert/strict";
import {sealVerifiedNativePackage,prepareNativeWorkerTransport,restoreNativeWorkerTransport} from "../src/nativeWorkerTransport.js";
const SHA="a".repeat(64),KIND="admitted-native-v1";
const item=(id=1,sha=SHA)=>({packageSha:sha,candidate:{airportId:id,icao:"TEST",pack:{airportId:id,source:"x-plane-apt.dat",code:"TEST",features:[{id:1}]},runways:[{ident:"05"}],procedures:[{points:[{lat:19,lng:-99}]}]}});
const env=items=>({wall:1,ground:Object.fromEntries(items.map(x=>[x.candidate.airportId,x.candidate.pack])),runways:Object.fromEntries(items.map(x=>[x.candidate.airportId,x.candidate.runways])),winds:{1:{speed:3}},nativeValidation:{kind:KIND,packages:items}});
function strip(e){const {ground,...rest}=e;return {...rest,nativeValidation:{...e.nativeValidation,packages:e.nativeValidation.packages.map(x=>{const {pack,...candidate}=x.candidate;return {...x,candidate};})}};}
function send(e,previous=new Map()){return prepareNativeWorkerTransport(e,strip(e),previous);}
function receive(w,ground,cache){const m=structuredClone({environment:w.environment,delta:w.nativeDelta});return restoreNativeWorkerTransport(m.environment,m.delta,ground,cache);}
test("cold sends full metadata; warm sends references and preserves exact contents",()=>{
 const a=sealVerifiedNativePackage(item()),b=sealVerifiedNativePackage(item(2)),e=env([a,b]),g=structuredClone(e.ground),cache=new Map();
 const cold=send(e),first=receive(cold,g,cache);assert.deepEqual(cold.stats,{sent:2,reused:0});assert.deepEqual(first,strip(e));
 assert.ok(Object.isFrozen(a.candidate.procedures[0].points[0]));assert.ok(Object.isFrozen(a.candidate.pack.features[0]));
 assert.ok(Object.isFrozen(first.nativeValidation.packages[0].candidate.procedures));assert.ok(Object.isFrozen(g[1].features));
 const warm=send({...e,wall:2},cold.next);assert.deepEqual(warm.stats,{sent:0,reused:2});assert.ok(warm.nativeDelta.entries.every(x=>!Object.hasOwn(x,"metadata")));assert.deepEqual(warm.environment.runways,{});
 const second=receive(warm,g,cache);assert.deepEqual(second,{...strip(e),wall:2});assert.equal(second.nativeValidation.packages[0],first.nativeValidation.packages[0]);assert.equal(second.runways[1],second.nativeValidation.packages[0].candidate.runways);
});
test("a replacement object is resent even with the same digest, and removed airports are evicted",()=>{
 const a=sealVerifiedNativePackage(item()),b=sealVerifiedNativePackage(item(2)),first=send(env([a,b])),cache=new Map(),g=structuredClone(env([a,b]).ground);receive(first,g,cache);
 const updated=item();updated.candidate.procedures[0].points[0].lat=20;sealVerifiedNativePackage(updated);
 const next=send(env([updated]),first.next),newGround=structuredClone(env([updated]).ground);assert.deepEqual(next.stats,{sent:1,reused:0});
 assert.deepEqual(receive(next,newGround,cache),strip(env([updated])));assert.equal(cache.size,1);assert.equal(cache.has(2),false);
});
test("mutable or independently supplied runway data retains full transport",()=>{
 const raw=item(),e=env([raw]);assert.equal(send(e).nativeDelta,null);assert.equal(Object.isFrozen(raw),false);
 const sealed=sealVerifiedNativePackage(item());const changed=env([sealed]);changed.runways[1]=structuredClone(changed.runways[1]);changed.runways[1][0].ident="23";
 const full=send(changed);assert.equal(full.nativeDelta,null);const cache=new Map([[1,{}]]);assert.deepEqual(receive(full,changed.ground,cache),strip(changed));assert.equal(cache.size,0);
});
test("missing cache, changed ground identity, digest mismatch and duplicate refs fail closed",()=>{
 const a=sealVerifiedNativePackage(item()),e=env([a]),g=structuredClone(e.ground),cache=new Map(),cold=send(e),warm=send(e,cold.next);
 assert.throws(()=>receive(warm,g,cache),/transport mismatch/);receive(cold,g,cache);
 assert.throws(()=>receive(warm,structuredClone(g),cache),/transport mismatch/);
 const wrong=structuredClone(warm);wrong.nativeDelta.entries[0].packageSha="b".repeat(64);assert.throws(()=>receive(wrong,g,cache),/transport mismatch/);
 const dup=structuredClone(warm);dup.nativeDelta.entries.push(dup.nativeDelta.entries[0]);assert.throws(()=>receive(dup,g,cache),/transport mismatch/);
 assert.deepEqual(receive(warm,g,cache),strip(e));
});
test("a restarted worker receives cold data; incorrect metadata or conflicting runways are rejected",()=>{
 const a=sealVerifiedNativePackage(item()),e=env([a]),cold=send(e),g=structuredClone(e.ground),cache=new Map();
 const bad=structuredClone(cold);bad.nativeDelta.entries[0].metadata.candidate.icao="WRONG";assert.throws(()=>receive(bad,g,cache),/transport mismatch/);
 const conflict=structuredClone(cold);conflict.environment.runways[1]=[];assert.throws(()=>receive(conflict,g,cache),/transport mismatch/);
 assert.deepEqual(receive(send(e,new Map()),g,cache),strip(e));
});
test("synthetic large procedure data is not cloned in the warm wire payload",()=>{
 const raw=item();raw.candidate.procedures[0].points=Array.from({length:5000},(_,i)=>({lat:19+i/1e6,lng:-99}));const e=env([sealVerifiedNativePackage(raw)]),cold=send(e),warm=send(e,cold.next);
 const size=x=>Buffer.byteLength(JSON.stringify({environment:x.environment,nativeDelta:x.nativeDelta}));
 assert.ok(size(warm)<size(cold)/100);assert.ok(size(warm)<size({environment:strip(e),nativeDelta:null})/100);
});
