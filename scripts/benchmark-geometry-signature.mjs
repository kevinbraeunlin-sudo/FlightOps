// Isolated synthetic serialization microbenchmark, not a POE flight test.
import assert from "node:assert/strict";
import {cpus} from "node:os";
import {airportGeometrySignature,registerWorkerGroundPackage} from "../src/airportGeometrySignature.js";
const size=Number(process.argv[2]??5000),iterations=Number(process.argv[3]??100);
if(!Number.isSafeInteger(size)||size<1||size>100000||!Number.isSafeInteger(iterations)||iterations<1||iterations>10000)throw Error("Invalid benchmark size or iterations");
const original={features:Array.from({length:size},(_,i)=>({id:"edge/"+i,kind:"taxiway",geometry:[{lat:19+i/1e6,lng:-99},{lat:19+(i+1)/1e6,lng:-99}]})),graph:{nodes:Object.fromEntries(Array.from({length:size+1},(_,i)=>[i,{lat:19+i/1e6,lng:-99}])),edges:Array.from({length:size},(_,i)=>({from:i,to:i+1,kind:"taxiway"}))}};
const worker=structuredClone(original),runways=[{ident:"05R",length:3900}],native=["benchmark-only","digest","source",[],[]];
const signature=g=>airportGeometrySignature(1,g,runways,native);
const expected=signature(original);
function loop(g,n){const at=performance.now();for(let i=0;i<n;i++)assert.deepEqual(signature(g),expected);return performance.now()-at;}
loop(original,5);
const uncachedMs=loop(original,iterations);registerWorkerGroundPackage(worker);
const coldMs=loop(worker,1),warmMs=loop(worker,iterations);
console.log(JSON.stringify({kind:"synthetic-signature-only",node:process.version,cpu:cpus()[0]?.model,features:size,iterations,signature:expected,uncachedMs,coldMs,warmMs},null,2));
