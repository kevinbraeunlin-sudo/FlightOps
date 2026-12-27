// Private movement-batch archive, not a save-schema migration. The caller
// owns a full JSON-normalized checkpoint and rejoins it before publication.
import {DAY,flightKey} from "./dispatchConstants.js";
export const FLIGHT_ARCHIVE_AGE_MS=DAY;
// Shared with the runway history index: unknown legacy controller state
// must stay on the original dynamic path.
export function runwayHistoryRecordClosed(r){
 const g=r?.groundPreview,z=g?.tower,l=g?.landing,c=g?.crossing;
 if(r?.status!=="complete"||!Number.isSafeInteger(r.actual?.IN)||g&&g.stage!=="On-block"||
    z&&z.stage!=="Handoff"||l&&l.stage!=="Vacated"||c&&c.clearedAt==null||
    !l&&g?.approach?.stage==="Go-around")return false;
 if(z&&Number.isFinite(z.offAt)&&
    (typeof z.plan?.key!=="string"||typeof z.plan.modelId!=="string"||
     !Number.isSafeInteger(z.plan.airportId??r.originId)))return false;
 if(l&&r.actual?.ON!=null&&
    (typeof l.plan?.key!=="string"||!Number.isSafeInteger(l.plan.airportId)||
     !Number.isFinite(r.actual.ON)||typeof l.modelId!=="string"))return false;
 return true;
}
function archiveEligible(r,cursor){
 if(!runwayHistoryRecordClosed(r)||r.ghost||!Number.isSafeInteger(r.aircraftId)||
    r.groundPreview?.stage!=="On-block"||r.groundPreview.pose?.airborne===true||
    r.groundPreview.motion&&r.groundPreview.motion.complete!==true||
    r.groundPreview.crossingContact?.controller==="Tower"||
    r.arrivalStand&&r.arrivalStand.status!=="Released"||
    r.arrivalService&&r.arrivalService.status!=="complete")return false;
 const milestones=["OUT","OFF","ON","IN"].map(k=>r.actual[k]);
 return milestones.every((v,i)=>Number.isSafeInteger(v)&&(!i||v>=milestones[i-1]))&&
    r.actual.IN<=cursor-FLIGHT_ARCHIVE_AGE_MS;
}
function protectReferences(s){
 const keep=new Set();
 for(const t of s.tails){
  keep.add(t.flightKey);keep.add(t.arrivalServiceKey);
  // Retain every remaining duty, and the previous duty for attach/turnaround.
  for(const d of t.duties.slice(Math.max(0,t.nextIndex-1)))keep.add(flightKey(d));
 }
 for(const e of s.queue)keep.add(e.key);
 // Active/future rows may still look up their inbound predecessor.
 for(const [key,r] of Object.entries(s.records))if(keep.has(key)||r.actual?.IN==null){
  keep.add(r.plannedPredecessorKey);keep.add(r.turnaround?.previousFlightKey);
 }
 return keep;
}
export function createFlightHistoryArchive(initial,{enabled=true}={}){
 const unchanged=()=>({liveState:initial,archivedCount:0,handoffs:null,restore:next=>next});
 if(!enabled||!Number.isSafeInteger(initial.cursor)||initial.ghostQueue?.length||
    initial.ghostArchive?.length||Object.keys(initial.groundTows??{}).length)return unchanged();
 const entries=Object.entries(initial.records);
 // Ghost retirement can legitimately delete records inside a batch; do not
 // mix that developer path with the strict production archive boundary.
 if(entries.some(([,r])=>r.ghost))return unchanged();
 const keep=protectReferences(initial),archived=new Map(),live=[];
 for(const [key,r] of entries){
  if(!keep.has(key)&&archiveEligible(r,initial.cursor))archived.set(key,r);
  else live.push([key,r]);
 }
 if(!archived.size)return unchanged();
 const order=new Map(entries.map(([key],i)=>[key,i])),history=[];
 for(const [key,r] of archived){
  const h=r.groundPreview?.landingHandoff??r.groundPreview?.lastMissedHandoff;
  if(h)history.push([key,h]);
 }
 return {liveState:{...initial,records:Object.fromEntries(live)},archivedCount:archived.size,
  handoffs:{order,entries:history},
  restore(next){
   // No record insertion/deletion is expected inside a production movement
   // batch. Fail closed if a new controller violates the archive boundary.
   if(Object.keys(next.records).length!==live.length||live.some(([key])=>!Object.hasOwn(next.records,key)))
    throw Error("Flight archive changed live record scope");
   const records=Object.fromEntries(entries.map(([key])=>[key,archived.has(key)?archived.get(key):next.records[key]]));
   return {...next,records};
  }};
}
// Archived handoffs are already untracked, and both inputs preserve original
// insertion order. Retain all handoffs (including expired ones) and exact ties.
export function mergeArchivedHandoffs(liveEntries,archive){
 if(!archive?.entries.length)return liveEntries.map(([,h])=>h);
 const old=archive.entries,order=archive.order,out=[];let i=0,j=0;
 while(i<old.length||j<liveEntries.length){
  if(j===liveEntries.length||i<old.length&&order.get(old[i][0])<order.get(liveEntries[j][0]))out.push(old[i++][1]);
  else out.push(liveEntries[j++][1]);
 }
 return out;
}
