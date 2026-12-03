// Reopen a closed connection only BEFORE a transaction is created.
export function createDatabaseConnection({name,version,upgrade,open=(n,v)=>indexedDB.open(n,v)}){
 let current=null;
 function invalidate(entry){if(current===entry)current=null;if(entry.db){try{entry.db.close();}catch{}}}
 function connect(){
  if(current)return current;
  const entry={db:null,promise:null};current=entry;
  entry.promise=new Promise((resolve,reject)=>{
   let req,settled=false;
   const fail=e=>{if(settled)return;settled=true;invalidate(entry);reject(e);};
   try{req=open(name,version);}catch(e){fail(e);return;}
   req.onupgradeneeded=()=>{if(current!==entry||settled){try{req.transaction.abort();}catch{}return;}upgrade(req.result);};
   req.onsuccess=()=>{const db=req.result;if(settled||current!==entry){db.close();return;}settled=true;entry.db=db;
    db.onversionchange=()=>invalidate(entry);
    db.onclose=()=>invalidate(entry);
    resolve(db);
   };
   req.onerror=()=>fail(req.error||Error("Local database could not open"));
   req.onblocked=()=>fail(Error("Close other FlightOps tabs and retry."));
  });
  return entry;
 }
 async function start(store,mode="readonly"){
  for(let attempt=0;attempt<2;attempt++){
   const entry=connect(),db=await entry.promise;
   try{return db.transaction(store,mode);}
   catch(e){if(e?.name!=="InvalidStateError")throw e;invalidate(entry);if(attempt===1)throw e;}
  }
 }
 return {start};
}
