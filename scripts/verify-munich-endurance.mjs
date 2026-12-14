// Independent, headless endurance test of the exact main-map Munich runtime.
// No game save, remote airport packs, artificial flight events or frame skipping.
import {readFileSync,mkdirSync,writeFileSync,appendFileSync} from "node:fs";
import {join} from "node:path";
import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {createMainMapMunichDay,advanceMainMapMunichDay,mainMapMunichSnapshot,DAY_START} from "../src/mainMapMunichDay.js";
const [pack="public/infrastructure/EDDM.json",out="endurance-results",countArg="100",minutesArg="1440",mode="full"]=process.argv.slice(2);
assert.ok(["full","--safety-checkpoint"].includes(mode));
const safetyCheckpoint=mode==="--safety-checkpoint";
if(safetyCheckpoint)assert.equal(Number(minutesArg),20,"Safety checkpoint must cover 20 simulated minutes");
const count=Number(countArg),minutes=Number(minutesArg),MIN=60000;
assert.ok(Number.isInteger(count)&&count>=1&&count<=100);
assert.ok(Number.isInteger(minutes)&&minutes>=20&&minutes<=1440);
mkdirSync(out,{recursive:true});
const trace=join(out,"samples.jsonl"),summaryPath=join(out,"summary.json");
writeFileSync(trace,"");
const catalogue=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(catalogue.airports.find(r=>[r[1],r[2],r[4]].includes("EDDM")));
const ground=normalizeStaticPack(JSON.parse(readFileSync(pack,"utf8")),home,DAY_START);
const started=performance.now(),runtime=createMainMapMunichDay(home,details.runways[home.id],ground,{},count);
assert.deepEqual(Object.keys(runtime.environment.ground),[String(home.id)]);
const initializationMs=performance.now()-started;
let previous=null,peakActive=0,peakMoving=0,peakHeap=0,peakRss=0,peakRecords=0,idleRun=0,longestIdle=0,peakBlocked=0,sampledIntrusions=0,batches=[],samples=0,firstRecycle=null,last=null;
const clock=()=>Math.round((runtime.lifecycle.cursor-DAY_START)/1000);
const p95=xs=>xs.length?[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*.95)-1]:0;
function save(status,error=null){
 const elapsedMs=performance.now()-started;
 const summary={status,error,revision:process.env.GITHUB_SHA??null,airport:"EDDM",requestedPool:count,requestedMinutes:minutes,simulatedSeconds:clock(),wallMs:Math.round(elapsedMs),initializationMs:Math.round(initializationMs),headlessRate:clock()*1000/Math.max(1,elapsedMs),peakActive,peakMoving,peakHeapMiB:peakHeap,peakRssMiB:peakRss,peakRecords,peakBlocked,sampledIntrusions,longestZeroMotionSamples:longestIdle,firstRecycleAtSecond:firstRecycle,batchP95Ms:p95(batches),batchPeakMs:Math.max(0,...batches),samples,latest:last,scope:"Node headless worker-equivalent; no browser rendering or iPhone memory measurement"};
 writeFileSync(summaryPath,JSON.stringify(summary,null,2)+"\n");
 return summary;
}
try{
 for(let minute=1;minute<=minutes;minute++){
  const before=runtime.lifecycle.cursor,t0=performance.now(),target=DAY_START+minute*MIN;
  advanceMainMapMunichDay(runtime,target);
  const batchMs=performance.now()-t0;
  assert.equal(runtime.lifecycle.cursor,target,"Simulation did not reach requested checkpoint");
  assert.ok(runtime.lifecycle.cursor>before);
  const {markers,report}=mainMapMunichSnapshot(runtime),l=runtime.lifecycle;
  const memory=process.memoryUsage(),heapMiB=Math.round(memory.heapUsed/1048576),rssMiB=Math.round(memory.rss/1048576);
  const recordCount=Object.keys(l.records).length;
  assert.ok(l.tails.length<=count,"Active pool exceeded");
  assert.equal(report.spawned-report.despawned,l.tails.length,"Spawn/retirement reconciliation");
  assert.equal(runtime.scenario.profile.fleet.length,l.tails.length,"Retired profile tail leaked");
  assert.ok(recordCount<=2*count,"Retired records leaked");
  assert.ok(runtime.scenario.profile.routes.length<=2*count+1,"Retired routes leaked");
  assert.equal(new Set(markers.map(m=>m.id)).size,markers.length,"Duplicate marker ID");
  assert.ok(markers.every(m=>[m.lat,m.lng,m.heading].every(Number.isFinite)),"Invalid marker pose");
  if(previous)for(const k of ["spawned","despawned","landings","departures","completed","turnarounds"])assert.ok(report[k]>=previous[k],"Counter decreased: "+k);
  if(report.turnarounds>0&&firstRecycle===null)firstRecycle=clock();
  peakActive=Math.max(peakActive,report.live);peakMoving=Math.max(peakMoving,report.moving);peakHeap=Math.max(peakHeap,heapMiB);peakRss=Math.max(peakRss,rssMiB);peakRecords=Math.max(peakRecords,recordCount);peakBlocked=Math.max(peakBlocked,report.blocked);sampledIntrusions+=report.runwayIntrusions;
  idleRun=report.moving===0?idleRun+1:0;longestIdle=Math.max(longestIdle,idleRun);batches.push(batchMs);samples++;
  last={minute,batchMs:Math.round(batchMs*10)/10,heapMiB,rssMiB,recordCount,...report};
  appendFileSync(trace,JSON.stringify(last)+"\n");
  previous=report;
  if(minute===1||minute%15===0||minute===minutes){
   const progress=save("running");console.log("MUNICH ENDURANCE",JSON.stringify({minute,active:report.live,moving:report.moving,landings:report.landings,onBlock:report.completed,departures:report.departures,despawned:report.despawned,turnarounds:report.turnarounds,blocked:report.blocked,wait:report.wait,heapMiB,rssMiB,headlessRate:progress.headlessRate,batchP95Ms:progress.batchP95Ms}));
  }
  assert.equal(report.runwayIntrusions,0,"Sampled runway intrusion");
  if(performance.now()-started>65*60*1000){console.log("MUNICH ENDURANCE TIME LIMIT",JSON.stringify(save("incomplete","65-minute compute budget reached")));process.exitCode=2;break;}
 }
 if(process.exitCode!==2){
  // Separate short safety gate: verify invariants through the previously
  // failing minute without pretending to establish 24h throughput.
  if(!safetyCheckpoint)assert.ok(last.landings>0&&last.departures>0&&last.despawned>0,"Missing local traffic flow");
  if(minutes>=180)assert.ok(last.turnarounds>0,"No actual turnaround departure during endurance test");
  const result=save(safetyCheckpoint?"safety-checkpoint-completed":"completed");console.log(safetyCheckpoint?"MUNICH SAFETY CHECKPOINT RESULT":"MUNICH ENDURANCE RESULT",JSON.stringify(result));
 }
}catch(e){console.error("MUNICH ENDURANCE FAILURE",JSON.stringify(save("failed",String(e?.stack||e))));process.exitCode=1;}
