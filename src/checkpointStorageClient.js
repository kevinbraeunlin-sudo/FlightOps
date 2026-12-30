import {commitPreparedAction} from "./storage.js";
import {storageClockStamp,storageTransitMs,recordCheckpointStorageTiming} from "./checkpointStorageTiming.js";
let worker=null,ready=null,mode="idle",serial=0,pending=null;
export const checkpointStorageMode=()=>mode;
function start(timing){
 if(mode==="local")return Promise.resolve(false);
 if(ready)return ready;
 ready=new Promise(resolve=>{
  let w,settled=false,timer;
  const fail=error=>{
   clearTimeout(timer);
   if(w)w.terminate();
   if(worker===w)worker=null;
   if(!settled){settled=true;mode="local";resolve(false);}
   else{ready=null;mode="idle";if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(error);}}
  };
  try{const constructing=performance.now(),startupSent=storageClockStamp(constructing);
   w=new Worker(new URL("./checkpointStorageWorker.js",import.meta.url),{type:"module"});worker=w;
   timing.workerConstructMs=performance.now()-constructing;
   timer=setTimeout(()=>fail(Error("Checkpoint storage worker initialization timed out")),5000);
   w.onmessage=({data:m})=>{
    const received=storageClockStamp();
    if(m.ready&&!settled){
     timing.startupToReadySignalMs=storageTransitMs(startupSent,m.readySent);
     timing.readySignalTransitMs=storageTransitMs(m.readySent,received);
     if(!m.supported){fail(Error("Worker IndexedDB unsupported"));return;}
     clearTimeout(timer);settled=true;mode="worker";resolve(true);return;
    }
    if(!pending||m.id!==pending.id)return;
    const p=pending;pending=null;clearTimeout(p.timer);
    if(m.ok){
     p.timing.workerMs=m.ms;
     p.timing.requestTransitMs=storageTransitMs(p.sent,m.received);
     p.timing.replyTransitMs=storageTransitMs(m.replyStarted,received);
     p.resolve(m.state);
    }
    else p.reject(Error(m.error));
   };
   w.onerror=e=>fail(Error(e.message||"Checkpoint storage worker failed"));
   w.onmessageerror=()=>fail(Error("Checkpoint storage response could not be decoded"));
  }catch(e){fail(e);}
 });
 return ready;
}
export async function commitAutomaticCheckpoint(state,revision){
 const at=performance.now(),timing={expectedRevision:revision,coldStart:mode==="idle"&&!ready,mode,outcome:"failed"};
 try{
  // Only fallback BEFORE submitting a write. Never retry an uncertain commit.
  const supported=await start(timing);
  timing.readyMs=performance.now()-at;timing.mode=mode;
  let saved;
  if(!supported){
   const localStarted=performance.now();
   try{saved=await commitPreparedAction(state,revision,"syncDispatcher");}
   finally{timing.localMs=performance.now()-localStarted;}
  }else{
   if(pending||!worker)throw Error("Checkpoint storage unavailable");
   saved=await new Promise((resolve,reject)=>{
    const id=++serial,w=worker;
    const timer=setTimeout(()=>{
     if(pending?.id!==id)return;
     pending=null;w.terminate();worker=null;ready=null;mode="idle";
     reject(Error("Checkpoint commit response timed out; reload saved revision"));
    },30000);
    const postStarted=performance.now(),sent=storageClockStamp(postStarted);
    pending={id,resolve,reject,timer,timing,sent};
    try{w.postMessage({type:"commit",id,state,revision});}
    catch(e){clearTimeout(timer);pending=null;reject(e);}
    finally{timing.requestPostMs=performance.now()-postStarted;}
   });
  }
  timing.outcome="committed";timing.committedRevision=saved.revision;
  return saved;
 }finally{
  timing.totalMs=performance.now()-at;
  recordCheckpointStorageTiming(timing);
 }
}
