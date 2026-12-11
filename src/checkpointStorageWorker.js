// Same validated durable revision transaction, off the UI thread.
import {commitPreparedAction} from "./storage.js";
self.onmessage=async({data:m})=>{
 if(m.type!=="commit")return;
 try{const start=performance.now(),state=await commitPreparedAction(m.state,m.revision,"syncDispatcher");
  self.postMessage({id:m.id,ok:true,state,ms:performance.now()-start});
 }catch(e){self.postMessage({id:m.id,ok:false,error:e instanceof Error?e.message:String(e)});}
};
self.postMessage({ready:true,supported:typeof indexedDB!=="undefined"});
