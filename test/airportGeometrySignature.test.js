import test from "node:test";
import assert from "node:assert/strict";
import {airportGeometrySignature,registerWorkerGroundPackage} from "../src/airportGeometrySignature.js";
function reference(id,g,r,native=null){
 const values=[g.features,g.nodes,g.edges,g.graph,r];if(native)values.push(native);
 const raw=JSON.stringify(values);let h=2166136261;
 for(let i=0;i<raw.length;i++)h=Math.imul(h^raw.charCodeAt(i),16777619);
 return [id,raw.length,h>>>0];
}
const pack=()=>({features:[{id:"Aé✈😀",geometry:[{lat:19.4,lng:-99.1}]}],graph:{nodes:{1:{lat:19.4}},edges:[{from:1,to:2}],positions:[]}});
const runway=()=>[{ident:"05R",length:3900}];
const native=()=>["admitted-native-v1","digest","source",[{stand:"67"}],[{points:[{lat:19.4}]}]];
test("worker cold and warm signatures exactly match the original bytes and hash, including Unicode and missing fields",()=>{
 const g=pack(),r=runway(),n=native();registerWorkerGroundPackage(g);
 for(const v of [null,n,null,n])assert.deepEqual(airportGeometrySignature(4731,g,r,v),reference(4731,g,r,v));
 assert.ok(Object.isFrozen(g.features[0].geometry[0]));assert.ok(Object.isFrozen(g.graph.nodes));
 assert.equal(Object.isFrozen(r),false);assert.equal(Object.isFrozen(n),false);
 assert.throws(()=>{g.graph.nodes[1].lat=0;},TypeError);
});
test("runway and native procedure changes still change the saved signature",()=>{
 const g=pack(),r=runway(),n=native();registerWorkerGroundPackage(g);
 const first=airportGeometrySignature(4731,g,r,n);r[0].length--;
 const second=airportGeometrySignature(4731,g,r,n);assert.notDeepEqual(first,second);assert.deepEqual(second,reference(4731,g,r,n));
 n[4][0].points[0].lat+=.01;
 const third=airportGeometrySignature(4731,g,r,n);assert.notDeepEqual(second,third);assert.deepEqual(third,reference(4731,g,r,n));
});
test("new package identity and replaced root geometry are never accepted from a stale prefix",()=>{
 const g=pack(),r=runway();registerWorkerGroundPackage(g);const first=airportGeometrySignature(4731,g,r);
 const replacement=structuredClone(g);replacement.features[0].id="new";registerWorkerGroundPackage(replacement);
 assert.notDeepEqual(airportGeometrySignature(4731,replacement,r),first);
 g.graph={nodes:{1:{lat:20}},edges:[]};
 const changed=airportGeometrySignature(4731,g,r);assert.notDeepEqual(changed,first);assert.deepEqual(changed,reference(4731,g,r));
 assert.deepEqual(airportGeometrySignature(4731,replacement,r),reference(4731,replacement,r));
});
test("direct callers retain mutable geometry and full validation",()=>{
 const g=pack(),r=runway();const first=airportGeometrySignature(4731,g,r);g.features[0].geometry[0].lat++;
 assert.equal(Object.isFrozen(g.features),false);const second=airportGeometrySignature(4731,g,r);
 assert.notDeepEqual(first,second);assert.deepEqual(second,reference(4731,g,r));
});
test("unsupported geometry falls back to original serialization without partial freezing",()=>{
 const g=pack(),r=runway();g.graph.extra=new Date("2026-12-27T00:00:00Z");registerWorkerGroundPackage(g);
 const first=airportGeometrySignature(4731,g,r);assert.equal(Object.isFrozen(g.features),false);
 g.graph.extra.setUTCDate(28);const second=airportGeometrySignature(4731,g,r);
 assert.notDeepEqual(first,second);assert.deepEqual(second,reference(4731,g,r));
});
test("distinct airport ids, ordered keys, sparse arrays and replacement after worker restart retain exact format",()=>{
 const g={features:[,undefined,null,{z:1,a:2}],nodes:{2:"b",1:"a"},edges:[],graph:null},r=runway();
 const first=airportGeometrySignature(1,g,r);const received=structuredClone(g);registerWorkerGroundPackage(received);
 assert.deepEqual(airportGeometrySignature(1,received,r),first);
 assert.deepEqual(airportGeometrySignature(2,received,r),reference(2,g,r));
 const restarted=structuredClone(received);registerWorkerGroundPackage(restarted);
 assert.deepEqual(airportGeometrySignature(1,restarted,r),first);
});
