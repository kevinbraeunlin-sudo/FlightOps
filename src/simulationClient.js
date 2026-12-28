import {prepareNativeWorkerTransport} from "./nativeWorkerTransport.js";
import {capturePerformance,recordJobPerformance,recordPerformance} from "./performanceDiagnostics.js";
import {runSimulationJob,groundDelta,rememberGround,splitNativeWorkerEnvironment} from "./simulationJobs.js";
import {createSimulationQueue} from "./simulationQueue.js";
import {decodeCheckpointResponse} from "./simulationRecordDelta.js";
const queue=createSimulationQueue(5),sentGround=new Map();
let sentNative=new Map(),lastNativeDelta=null,nativeSent=0,nativeReused=0;
let worker=null,active=null,serial=0,mode="idle",completed=0,lastMs=null,lastError=null,lastRecordDelta=null,lastJobCounts={},lastCheckpointCounts={};
export function simulationDiagnostics(){return {mode,completed,lastMs,lastError,lastRecordDelta,lastJobCounts,lastCheckpointCounts,lastNativeDelta,nativeSent,nativeReused,queued:queue.size(),active:active?.job.type||null};}
function finish(error,value,ms,counts){
 const task=active;if(!task)return;active=null;clearTimeout(task.timer);
 if(error){lastError=String(error);lastJobCounts={};task.reject(error);}else{completed++;lastMs=ms;lastError=null;lastJobCounts=counts??{};if(task.recordDelta)lastCheckpointCounts=lastJobCounts;lastNativeDelta=task.nativeStats??null;if(lastNativeDelta){nativeSent+=lastNativeDelta.sent;nativeReused+=lastNativeDelta.reused;}task.resolve(value);}
 pump();
}
function resetWorker(){if(worker)worker.terminate();worker=null;sentGround.clear();sentNative.clear();}
function createWorker(){
 if(mode==="local")return false;
 try{
  worker=new Worker(new URL("./simulationWorker.js",import.meta.url),{type:"module"});const instance=worker;mode="worker";
  worker.onmessage=({data:m})=>{
   if(worker!==instance||!active||m.id!==active.id)return;
   if(!m.ok){resetWorker();finish(Error(m.error));return;}
   let value;
   try{
    if(m.recordDelta!=null&&!active.recordDelta)throw Error("Unexpected simulation record delta");
    const decodeStarted=performance.now();
    value=decodeCheckpointResponse(active.job.state,m);
    if(active.recordDelta){recordPerformance("simulation-response-decode",performance.now()-decodeStarted);recordJobPerformance(m.timings);}
    if(active.recordDelta)lastRecordDelta=m.recordDelta?{total:m.recordDelta.keys.length,reused:m.recordDelta.reused.length,sent:m.recordDelta.keys.length-m.recordDelta.reused.length}:null;
   }catch(e){resetWorker();finish(e);return;}
   finish(null,value,m.ms,m.counts);
  };
  worker.onerror=e=>{if(worker!==instance)return;const error=Error(e.message||"Simulation worker failed");resetWorker();if(!completed)mode="local";finish(error);};
  worker.onmessageerror=()=>{if(worker!==instance)return;resetWorker();finish(Error("Simulation response could not be decoded"));};
  return true;
 }catch(e){resetWorker();mode="local";lastError=String(e);return false;}
}
function pump(){
 if(active)return;const task=queue.take();if(!task)return;active=task;
 const env=task.environment;
 if(!worker&&!createWorker()){
  // Compatibility only: no promise of smooth rendering without worker support.
  setTimeout(()=>{if(active!==task)return;try{const start=performance.now(),result=capturePerformance(()=>runSimulationJob(task.job.adaptiveReplay===undefined?task.job:{...task.job,adaptiveReplay:1},env)),ms=performance.now()-start;if(task.recordDelta)recordJobPerformance(result.timings);finish(null,result.value,ms,result.counts);}catch(e){finish(e);}},0);return;
 }
 try{
  let environment=null,delta=null,nativeDelta=null,nextNative=new Map();
  if(env){const {ground,...rest}=splitNativeWorkerEnvironment(env),transport=prepareNativeWorkerTransport(env,rest,sentNative);environment=transport.environment;nativeDelta=transport.nativeDelta;nextNative=transport.next;task.nativeStats=transport.stats;delta=groundDelta(sentGround,ground);}
  task.timer=setTimeout(()=>{resetWorker();finish(Error("Simulation calculation timed out; retry from last saved checkpoint"));},90000);
  const postStarted=performance.now();
  worker.postMessage({id:task.id,job:task.job,environment,delta,nativeDelta,recordDelta:task.recordDelta});
  if(task.recordDelta)recordPerformance("simulation-request-post",performance.now()-postStarted);
  if(env)rememberGround(sentGround,env.ground);
  sentNative=nextNative;
 }catch(e){resetWorker();finish(e);}
}
export function requestSimulation(job,environment=null,{key=job.type,priority=0,interruptForecast=false}={}){
 return new Promise((resolve,reject)=>{queue.add({id:++serial,key,priority,job,environment,resolve,reject,timer:null,recordDelta:key==="automatic-sync"&&job.type==="action"&&job.action?.type==="syncDispatcher"&&!!job.state?.poeOperations});
  // Only an overdue authoritative replay can interrupt a read-only forecast.
  // Never terminate an active action or a local compatibility calculation.
  if(interruptForecast&&worker&&active?.job.type==="forecast"&&active.priority<priority){resetWorker();finish(Error("Simulation request superseded by catch-up"));}else pump();});
}
