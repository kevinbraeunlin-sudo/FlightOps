// Revision-bound response compression for automatic POE checkpoints only.
// The authoritative computation and durable save still use the full state.
// Compare actual contents, not status alone: completed flights may still
// change their arrival service, stand release, booking or economy fields.
const plain=x=>x!==null&&typeof x==="object"&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
function exact(a,b){
 if(Object.is(a,b))return true;
 if(a===null||b===null||typeof a!=="object"||typeof b!=="object")return false;
 const array=Array.isArray(a);
 if(array!==Array.isArray(b)||array&&a.length!==b.length||!array&&(!plain(a)||!plain(b)))return false;
 const ak=Object.keys(a),bk=Object.keys(b);
 return ak.length===bk.length&&ak.every((key,i)=>key===bk[i]&&exact(a[key],b[key]));
}
const completed=r=>r?.status==="complete"&&Number.isSafeInteger(r.actual?.IN);
const recordsOf=s=>s?.poeOperations?.lifecycle?.records;
export function encodeCheckpointResponse(job,next){
 const base=job?.state,old=recordsOf(base),records=recordsOf(next);
 if(job?.type!=="action"||job.action?.type!=="syncDispatcher"||!plain(old)||!plain(records)||
    !Number.isSafeInteger(base.revision)||next.revision!==base.revision+1)return {value:next};
 const keys=Object.keys(records),changed=[],reused=[];
 for(const key of keys){
  const row=records[key],prior=Object.hasOwn(old,key)?old[key]:null;
  if(completed(prior)&&completed(row)&&exact(prior,row))reused.push(key);
  else changed.push([key,row]);
 }
 if(!reused.length)return {value:next};
 const value={...next,poeOperations:{...next.poeOperations,lifecycle:{...next.poeOperations.lifecycle,records:Object.fromEntries(changed)}}};
 return {value,recordDelta:{version:1,baseRevision:base.revision,revision:next.revision,keys,reused}};
}
export function decodeCheckpointResponse(base,message){
 const delta=message.recordDelta,value=message.value;
 if(delta==null)return value;
 const previous=recordsOf(base),changed=recordsOf(value);
 const invalid=()=>{throw Error("Invalid simulation record delta; retry from last saved checkpoint");};
 if(delta.version!==1||!Number.isSafeInteger(base?.revision)||delta.baseRevision!==base.revision||
    delta.revision!==base.revision+1||value?.revision!==delta.revision||!plain(previous)||!plain(changed)||
    !Array.isArray(delta.keys)||!Array.isArray(delta.reused))return invalid();
 const keys=new Set(delta.keys),reused=new Set(delta.reused);
 if(keys.size!==delta.keys.length||reused.size!==delta.reused.length||
    delta.keys.some(k=>typeof k!=="string")||delta.reused.some(k=>!keys.has(k)||!Object.hasOwn(previous,k)||!completed(previous[k])||Object.hasOwn(changed,k))||
    Object.keys(changed).some(k=>!keys.has(k))||Object.keys(changed).length+reused.size!==keys.size)return invalid();
 const rows=[];
 for(const k of delta.keys){
  if(reused.has(k))rows.push([k,previous[k]]);
  else if(Object.hasOwn(changed,k))rows.push([k,changed[k]]);
  else return invalid();
 }
 // Reuse only from this request's immutable UI checkpoint, not a global
 // cache or a previous worker reply. Storage still validates the full result.
 return {...value,poeOperations:{...value.poeOperations,lifecycle:{...value.poeOperations.lifecycle,records:Object.fromEntries(rows)}}};
}
