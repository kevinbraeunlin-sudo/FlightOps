// Same validated durable revision transaction, off the UI thread.
import {commitPreparedAction} from "./storage.js";
import {storageClockStamp} from "./checkpointStorageTiming.js";
self.onmessage=async({data:m})=>{
 if(m.type!=="commit")return;
 try{const start=performance.now(),received=storageClockStamp(start),state=await commitPreparedAction(m.state,m.revision,"syncDispatcher");
  const finished=performance.now();
  self.postMessage({id:m.id,ok:true,state,ms:finished-start,received,replyStarted:storageClockStamp(finished)});
 }catch(e){self.postMessage({id:m.id,ok:false,error:e instanceof Error?e.message:String(e)});}
};
self.postMessage({ready:true,supported:typeof indexedDB!=="undefined",readySent:storageClockStamp()});
