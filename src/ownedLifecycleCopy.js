// Internal live-batch copy policy. The caller must first JSON-clone the
// checkpoint, so shared rows never refer to the caller's saved state.
import {flightKey} from "./dispatchConstants.js";
const clone=x=>JSON.parse(JSON.stringify(x));
function referencedKeys(s){
 const keys=new Set();
 for(const t of s.tails){
  keys.add(t.flightKey);keys.add(t.arrivalServiceKey);
  keys.add(s.records[t.flightKey]?.turnaround?.previousFlightKey);
  // A lifecycle event can attach the next duty, or terminal cleanup can
  // finish inside drain(). Protect the current and next two duty positions
  // before the copy, even if they have no active flightKey yet.
  for(let i=Math.max(0,t.nextIndex-1);i<=t.nextIndex+2;i++)
   if(t.duties?.[i])keys.add(flightKey(t.duties[i]));
 }
 for(const e of s.queue)keys.add(e.key);
 return keys;
}
function detachedHistory(r){
 return r?.status==="complete"&&Number.isSafeInteger(r.actual?.IN)&&
  (!r.groundPreview||r.groundPreview.stage==="On-block")&&
  (!r.arrivalStand||r.arrivalStand.status==="Released")&&
  (!r.arrivalService||r.arrivalService.status==="complete");
}
function untouchedFuture(r,cursor){
 return (r?.status==="planned"||r?.status==="unassigned")&&
  Number.isSafeInteger(r.scheduled)&&r.scheduled>cursor&&
  r.actual&&Object.keys(r.actual).length===0&&
  !r.groundPreview&&!r.arrivalStand&&!r.arrivalService&&!r.turnaround&&
  !r.ghost&&!r.historicalRoute&&!r.flightPlan;
}
export function createOwnedLifecycleCopy(initial){
 const referenced=referencedKeys(initial),shareable=new Map();
 for(const [key,r] of Object.entries(initial.records))
  if(!referenced.has(key)&&(detachedHistory(r)||untouchedFuture(r,initial.cursor)))shareable.set(key,r);
 return function copy(s){
  if(!shareable.size)return clone(s);
  const protectedKeys=referencedKeys(s),keys=Object.keys(s.records),mutable=Object.create(null);
  let reused=0;
  for(const key of keys){
   const r=s.records[key];
   if(shareable.get(key)===r&&!protectedKeys.has(key)&&
      (detachedHistory(r)||untouchedFuture(r,s.cursor)))reused++;
   else mutable[key]=r;
  }
  if(!reused)return clone(s);
  const next=clone({...s,records:mutable});
  // Preserve order and JSON normalization of all copied fields. Once a row
  // becomes active or approaches attachment, its original identity is lost
  // and it can no longer be shared by this batch.
  next.records=Object.fromEntries(keys.map(key=>[key,Object.hasOwn(mutable,key)?next.records[key]:s.records[key]]));
  return next;
 };
}
