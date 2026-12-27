// Primary, archived flight records and undo snapshots use separate keys in
// the SAME store and transaction. DB version 3 excludes older writers.
// Public backup schema remains 1; callbacks always receive complete state.
import {FLIGHT_ARCHIVE_KEY,hydrateStoredFlightArchive,splitStoredFlightArchive,assertArchivedHistoryRetained} from "./durableFlightArchive.js";
export const PRIMARY_SAVE_KEY="primary",UNDO_SAVE_KEY="undo-history";
export function runSaveTransaction(tx,storeName,fn,initial,{needsHistory=true,schema=1}={}){
 return new Promise((resolve,reject)=>{
  const store=tx.objectStore(storeName),req=store.get(PRIMARY_SAVE_KEY);
  let result,failure;
  const abort=e=>{failure=e;try{tx.abort();}catch{reject(e);}};
  function process(raw,archive,history,exists){
   try{
    const separated=raw.historySeparated===true;
    if((!separated||needsHistory)&&!Array.isArray(history))throw Error("Invalid local undo history");
    const state=hydrateStoredFlightArchive(raw,archive);
    // No-history operations never read or rewrite the separated undo key.
    const current={schema:raw.schema,state,...(Array.isArray(history)?{history}:{})};
    const next=fn(current);result=next.state;
    if(next===current&&exists)return;
    if(next.schema!==schema)throw Error("Unsupported save schema.");
    if(!needsHistory&&next.history!==current.history)throw Error("Checkpoint cannot change undo history");
    if(!needsHistory)assertArchivedHistoryRetained(archive,next.state);
    const split=splitStoredFlightArchive(next.state,archive);
    if(!separated||needsHistory&&next.history!==history){
     if(!Array.isArray(next.history))throw Error("Invalid local undo history");
     store.put(next.history,UNDO_SAVE_KEY);
    }
    if(split.writeArchive){
     if(split.archive)store.put(split.archive,FLIGHT_ARCHIVE_KEY);
     else store.delete(FLIGHT_ARCHIVE_KEY);
    }
    store.put({schema:next.schema,state:split.state,historySeparated:true,...(split.manifest?{flightArchive:split.manifest}:{})},PRIMARY_SAVE_KEY);
   }catch(e){abort(e);}
  }
  function readUndo(raw,archive,exists){
   try{
    if(raw.historySeparated===true){
     if(!needsHistory){process(raw,archive,undefined,exists);return;}
     const undo=store.get(UNDO_SAVE_KEY);
     undo.onsuccess=()=>process(raw,archive,undo.result,exists);
    }else process(raw,archive,raw.history,exists);
   }catch(e){abort(e);}
  }
  req.onsuccess=()=>{
   try{
    const exists=req.result!=null,raw=req.result??initial();
    if(raw.schema!==schema)throw Error("Unsupported save schema.");
    if(Object.hasOwn(raw,"flightArchive")){
     const archived=store.get(FLIGHT_ARCHIVE_KEY);
     archived.onsuccess=()=>readUndo(raw,archived.result??null,exists);
    }else readUndo(raw,null,exists);
   }catch(e){abort(e);}
  };
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(failure||tx.error||Error("Local save failed."));
  tx.onerror=()=>{};
 });
}
