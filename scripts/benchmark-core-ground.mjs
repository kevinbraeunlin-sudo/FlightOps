// Synthetic ground-load benchmark; not airport admission, worker or iPhone evidence.
import assert from "node:assert/strict";
import fs from "node:fs";
import {performance} from "node:perf_hooks";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveShape,liveShapesConflict,stepLiveGround} from "../src/liveAircraftGround.js";

const origin={lat:48.69,lng:9.22},models=["a320neo","787-9","777-300er"];
const steps=60,counts=[10,25,50,100,250],rows=[];
const point=(x,y)=>offset(offset(origin,90,x/1852),0,y/1852);
function fleet(n){
 // Separate straight lanes, three aircraft per lane. Same movement authority
 // and full physical envelope; enough spacing to avoid a synthetic conflict.
 return Array.from({length:n},(_,i)=>{
  const modelId=models[i%models.length],lane=Math.floor(i/3),s=(i%3)*250;
  const path=liveGroundPath([point(0,lane*200),point(1800,lane*200)],modelId,22.5);
  return {id:i+1,modelId,path,s,v:0,end:path.length,pose:livePose(path,s),priority:i+1};
 });
}
const run=(initial,count)=>{let state=initial;for(let i=0;i<count;i++)state=stepLiveGround(state,origin);return state;};
function assertNoOverlap(state){
 const shapes=state.map(t=>liveShape(t.pose,t.modelId,origin));
 for(let i=0;i<shapes.length;i++)for(let j=i+1;j<shapes.length;j++)assert.ok(!liveShapesConflict([shapes[i]],[shapes[j]]),`Overlap ${state[i].id}/${state[j].id}`);
}
fs.mkdirSync("core-benchmark-results",{recursive:true});
const save=()=>fs.writeFileSync("core-benchmark-results/ground.json",JSON.stringify({
 revision:process.env.GITHUB_SHA??null,node:process.version,platform:process.platform,
 scope:"Synthetic AFC straight lanes, no airport/runway controller/worker/renderer; not admission or device performance",
 simulatedSeconds:steps,rows
},null,2));
save();
for(const n of counts){
 const initial=fleet(n);assertNoOverlap(initial);
 run(initial,3); // warmup; fresh immutable initial state for measurement
 const before=process.memoryUsage(),start=performance.now();
 const midpoint=run(initial,steps/2),final=run(midpoint,steps/2);
 const ms=performance.now()-start,after=process.memoryUsage();
 assert.equal(final.length,n);assertNoOverlap(final);
 const initialById=new Map(initial.map(t=>[t.id,t]));
 assert.ok(final.every(t=>Number.isFinite(t.s)&&t.s>initialById.get(t.id).s&&Number.isFinite(t.v)));
 assert.deepEqual(run(JSON.parse(JSON.stringify(midpoint)),steps/2),final,"Checkpoint replay differs");
 const row={aircraft:n,elapsedMs:Math.round(ms*100)/100,msPerStep:Math.round(ms/steps*100)/100,
 simulatedSecondsPerWallSecond:Math.round(steps/(ms/1000)*100)/100,
 heapBeforeBytes:before.heapUsed,heapAfterBytes:after.heapUsed,rssAfterBytes:after.rss,
 checkpointReplay:true,initialAndFinalOverlapCheck:true};
 rows.push(row);save();console.log(JSON.stringify(row));
}
