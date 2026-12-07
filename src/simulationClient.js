import {runSimulationJob,groundDelta,rememberGround} from "./simulationJobs.js";
import {createSimulationQueue} from "./simulationQueue.js";
const queue=createSimulationQueue(5),sentGround=new Map();
let worker=null,active=null,serial=0,mode="idle",completed=0,lastMs=null,lastError=null;
export function simulationDiagnostics(){return {mode,completed,lastMs,lastError,queued:queue.size(),active:active?.job.type||null};}
function finish(error,value,ms){
 const task=active;if(!task)return;active=null;clearTimeout(task.timer);
 if(error){lastError=String(error);task.reject(error);}else{completed++;lastMs=ms;lastError=null;task.resolve(value);}
 pump();
}
function resetWorker(){if(worker)worker.terminate();worker=null;sentGround.clear();}
function createWorker(){
 if(mode==="local")return false;
 try{
  worker=new Worker(new URL("./simulationWorker.js",import.meta.url),{type:"module"});const instance=worker;mode="worker";
  worker.onmessage=({data:m})=>{if(!active||m.id!==active.id)return;m.ok?finish(null,m.value,m.ms):finish(Error(m.error));};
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
  setTimeout(()=>{if(active!==task)return;try{const start=performance.now(),value=runSimulationJob(task.job,env);finish(null,value,performance.now()-start);}catch(e){finish(e);}},0);return;
 }
 try{
  let environment=null,delta=null;
  if(env){const {ground,...rest}=env;environment=rest;delta=groundDelta(sentGround,ground);}
  task.timer=setTimeout(()=>{resetWorker();finish(Error("Simulation calculation timed out; retry from last saved checkpoint"));},90000);
  worker.postMessage({id:task.id,job:task.job,environment,delta});
  if(env)rememberGround(sentGround,env.ground);
 }catch(e){resetWorker();finish(e);}
}
export function requestSimulation(job,environment=null,{key=job.type,priority=0,interruptForecast=false}={}){
 return new Promise((resolve,reject)=>{queue.add({id:++serial,key,priority,job,environment,resolve,reject,timer:null});
  // Only an overdue authoritative replay can interrupt a read-only forecast.
  // Never terminate an active action or a local compatibility calculation.
  if(interruptForecast&&worker&&active?.job.type==="forecast"&&active.priority<priority){resetWorker();finish(Error("Simulation request superseded by catch-up"));}else pump();});
}
