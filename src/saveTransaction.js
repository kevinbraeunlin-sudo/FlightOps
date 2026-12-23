// Keep current save and undo snapshots in separate keys of the SAME store.
// All changes, including lazy migration from inline history, are atomic.
// DB version 2 blocks older clients that would otherwise overwrite this layout.
// The public backup schema remains 1.
export const PRIMARY_SAVE_KEY="primary",UNDO_SAVE_KEY="undo-history";
export function runSaveTransaction(tx,storeName,fn,initial,{needsHistory=true,schema=1}={}){
 return new Promise((resolve,reject)=>{
  const store=tx.objectStore(storeName),req=store.get(PRIMARY_SAVE_KEY);
  let result,failure;
  const abort=e=>{failure=e;try{tx.abort();}catch{reject(e);}};
  function process(raw,history,exists){
   try{
    const separated=raw.historySeparated===true;
    if((!separated||needsHistory)&&!Array.isArray(history))throw Error("Invalid local undo history");
    // No-history operations never read or rewrite the separated undo key.
    const current={schema:raw.schema,state:raw.state,...(Array.isArray(history)?{history}:{})};
    const next=fn(current);result=next.state;
    if(next===current&&exists)return;
    if(next.schema!==schema)throw Error("Unsupported save schema.");
    if(!needsHistory&&next.history!==current.history)throw Error("Checkpoint cannot change undo history");
    if(!separated||needsHistory&&next.history!==history){
     if(!Array.isArray(next.history))throw Error("Invalid local undo history");
     store.put(next.history,UNDO_SAVE_KEY);
    }
    store.put({schema:next.schema,state:next.state,historySeparated:true},PRIMARY_SAVE_KEY);
   }catch(e){abort(e);}
  }
  req.onsuccess=()=>{
   try{
    const exists=req.result!=null,raw=req.result??initial();
    if(raw.schema!==schema)throw Error("Unsupported save schema.");
    if(raw.historySeparated===true){
     if(!needsHistory){process(raw,undefined,exists);return;}
     const undo=store.get(UNDO_SAVE_KEY);
     undo.onsuccess=()=>process(raw,undo.result,exists);
    }else process(raw,raw.history,exists);
   }catch(e){abort(e);}
  };
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(failure||tx.error||Error("Local save failed."));
  tx.onerror=()=>{};
 });
}
