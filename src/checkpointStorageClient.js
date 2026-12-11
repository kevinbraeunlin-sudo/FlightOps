import {commitPreparedAction} from "./storage.js";
import {recordPerformance} from "./performanceDiagnostics.js";
let worker=null,ready=null,mode="idle",serial=0,pending=null;
export const checkpointStorageMode=()=>mode;
function start(){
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
  try{w=new Worker(new URL("./checkpointStorageWorker.js",import.meta.url),{type:"module"});worker=w;
   timer=setTimeout(()=>fail(Error("Checkpoint storage worker initialization timed out")),5000);
   w.onmessage=({data:m})=>{
    if(m.ready&&!settled){
     if(!m.supported){fail(Error("Worker IndexedDB unsupported"));return;}
     clearTimeout(timer);settled=true;mode="worker";resolve(true);return;
    }
    if(!pending||m.id!==pending.id)return;
    const p=pending;pending=null;clearTimeout(p.timer);
    if(m.ok){recordPerformance("storage-worker",m.ms);p.resolve(m.state);}
    else p.reject(Error(m.error));
   };
   w.onerror=e=>fail(Error(e.message||"Checkpoint storage worker failed"));
   w.onmessageerror=()=>fail(Error("Checkpoint storage response could not be decoded"));
  }catch(e){fail(e);}
 });
 return ready;
}
export async function commitAutomaticCheckpoint(state,revision){
 const at=performance.now();
 try{
  // Only fallback BEFORE submitting a write. Never retry an uncertain commit.
  if(!await start())return await commitPreparedAction(state,revision,"syncDispatcher");
  if(pending||!worker)throw Error("Checkpoint storage unavailable");
  return await new Promise((resolve,reject)=>{
   const id=++serial,w=worker;
   const timer=setTimeout(()=>{
    if(pending?.id!==id)return;
    pending=null;w.terminate();worker=null;ready=null;mode="idle";
    reject(Error("Checkpoint commit response timed out; reload saved revision"));
   },30000);
   pending={id,resolve,reject,timer};
   try{w.postMessage({type:"commit",id,state,revision});}
   catch(e){clearTimeout(timer);pending=null;reject(e);}
  });
 }finally{recordPerformance("storage-roundtrip",performance.now()-at);}
}
