import test from "node:test";
import assert from "node:assert/strict";
import {summarizeMapTrace,summarizeCpuProfile} from "../scripts/profile-player-map-start.mjs";

test("Chromium trace summary attributes nested long work to the correct renderer thread",()=>{
 const trace={traceEvents:[
  {ph:"M",name:"thread_name",pid:1,tid:2,args:{name:"CrRendererMain"}},
  {ph:"M",name:"thread_name",pid:1,tid:3,args:{name:"Compositor"}},
  {ph:"X",name:"RunTask",cat:"toplevel",pid:1,tid:2,ts:1000,dur:100000},
  {ph:"X",name:"FunctionCall",cat:"devtools.timeline",pid:1,tid:2,ts:2000,dur:90000,args:{data:{url:"app.js",lineNumber:2,columnNumber:3}}},
  {ph:"X",name:"Paint",cat:"devtools.timeline",pid:1,tid:2,ts:102000,dur:11000},
  {ph:"X",name:"DrawFrame",cat:"viz",pid:1,tid:3,ts:1000,dur:70000},
  {ph:"R",name:"flightops-profile-map-visible",pid:1,tid:2,ts:800}
 ]};
 const s=summarizeMapTrace(trace);
 assert.equal(s.rendererLongTasks.length,1);assert.equal(s.rendererLongTasks[0].durationMs,100);
 assert.deepEqual(s.rendererLongTasks[0].longestChildren.map(e=>e.name),["FunctionCall"]);
 assert.equal(s.rendererLongTasks[0].longestChildren[0].url,"app.js");
 assert.equal(s.graphicsLongEvents[0].thread,"Compositor");
 assert.equal(s.marks[0].name,"flightops-profile-map-visible");
 assert.deepEqual(summarizeMapTrace({}).rendererLongTasks,[]);
});
test("CPU sample weights preserve leaf-to-root stack and microsecond conversion",()=>{
 const profile={startTime:0,endTime:12000,nodes:[{id:1,callFrame:{functionName:"root"},children:[2,3]},{id:2,callFrame:{functionName:"map",url:"map.js",lineNumber:1,columnNumber:2}},{id:3,callFrame:{functionName:"other"}}],samples:[2,3,2],timeDeltas:[2000,3000,7000]};
 const s=summarizeCpuProfile(profile);assert.equal(s.durationMs,12);assert.equal(s.samples,3);
 assert.equal(s.top[0].sampledMs,9);assert.deepEqual(s.top[0].stack.map(x=>x.function),["map","root"]);
 assert.equal(s.top[0].stack[0].column,2);
});
