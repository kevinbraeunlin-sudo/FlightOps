// Physical storage v4. Public checkpoint and backup schema are unchanged.
import {DAY} from "./dispatchConstants.js";
import {FLIGHT_ARCHIVE_KEY,hydrateStoredFlightArchive,splitStoredFlightArchive} from "./durableFlightArchive.js";
export const ARCHIVE_CHUNK_SIZE=128,ARCHIVE_CHUNK_PREFIX=FLIGHT_ARCHIVE_KEY+":";
const invalid=()=>{throw Error("Invalid local flight archive; download recovery data before retrying");};
const validId=id=>typeof id==="string"&&/^\d+:\d+$/.test(id);
export const archiveChunkKey=id=>ARCHIVE_CHUNK_PREFIX+id;
function exact(a,b){
 if(Object.is(a,b))return true;
 if(a===null||b===null||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
 const plain=x=>Array.isArray(x)||[Object.prototype,null].includes(Object.getPrototypeOf(x));
 if(!plain(a)||!plain(b)||Array.isArray(a)&&a.length!==b.length)return false;
 const ak=Object.keys(a),bk=Object.keys(b);
 return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&exact(a[k],b[k]));
}
function descriptors(m){
 if(!Array.isArray(m?.chunks)||!m.chunks.length||m.chunks.length>10000)return invalid();
 const ids=new Set(),keys=new Set();
 for(const c of m.chunks){
  if(!validId(c?.id)||ids.has(c.id)||!Number.isSafeInteger(c.generation)||c.generation<0||c.generation>m.generation||!Array.isArray(c.keys)||!c.keys.length||c.keys.length>ARCHIVE_CHUNK_SIZE)return invalid();
  ids.add(c.id);
  for(const k of c.keys){if(typeof k!=="string"||keys.has(k))return invalid();keys.add(k);}
 }
 if(!Array.isArray(m.archivedKeys)||keys.size!==m.archivedKeys.length||m.archivedKeys.some(k=>!keys.has(k)))return invalid();
 return m.chunks;
}
export function assembleArchive(raw,chunks){
 const m=raw.flightArchive,rows=new Map();
 for(const d of descriptors(m)){
  const c=chunks.get(d.id);
  if(c?.version!==1||c.id!==d.id||c.generation!==d.generation||!c.records||Array.isArray(c.records)||!exact(Object.keys(c.records),d.keys))return invalid();
  for(const k of d.keys){const r=c.records[k];if(!r||!Number.isSafeInteger(r.scheduled)||String(Math.floor(r.scheduled/DAY))!==d.id.split(":")[0])return invalid();rows.set(k,r);}
 }
 if(chunks.size!==m.chunks.length)return invalid();
 const archive={version:1,generation:m.generation,records:Object.fromEntries(m.archivedKeys.map(k=>[k,rows.get(k)]))};
 // The complete manifest coverage/order and revision check runs at hydration.
 return archive;
}
export function hydrateArchiveLayout(raw,layout){
 if(layout.error)throw layout.error;
 if(raw.flightArchive?.version===2)return hydrateStoredFlightArchive({...raw,flightArchive:{...raw.flightArchive,version:1}},layout.archive);
 return hydrateStoredFlightArchive(raw,layout.archive);
}
// Requests are queued while the primary get callback's transaction is active.
// Never trust a process-local cached chunk in place of its durable value.
export function readArchiveLayout(store,raw,done){
 const layout={archive:null,chunks:new Map(),legacy:false,error:null};
 if(!Object.hasOwn(raw,"flightArchive")){done(layout);return;}
 if(raw.flightArchive?.version===1){const req=store.get(FLIGHT_ARCHIVE_KEY);req.onsuccess=()=>{layout.archive=req.result??null;layout.legacy=true;done(layout);};return;}
 let list;
 try{if(raw.flightArchive?.version!==2)return invalid();list=descriptors(raw.flightArchive);}catch(e){layout.error=e;done(layout);return;}
 let pending=list.length;
 for(const d of list){const req=store.get(archiveChunkKey(d.id));req.onsuccess=()=>{
  layout.chunks.set(d.id,req.result??null);
  if(--pending===0){try{layout.archive=assembleArchive(raw,layout.chunks);}catch(e){layout.error=e;}done(layout);}
 };}
}
export function planArchiveLayout(state,previous){
 const split=splitStoredFlightArchive(state,previous.archive),writes=new Map(),deletes=new Set();
 if(previous.legacy)deletes.add(FLIGHT_ARCHIVE_KEY);
 const chunks=new Map(),manifest=split.manifest;
 if(manifest&&previous.legacy)manifest.generation=state.revision;
 if(manifest){
  if(!split.writeArchive&&!previous.legacy&&previous.chunks.size){
   const list=[...previous.chunks.values()].map(c=>({id:c.id,generation:c.generation,keys:Object.keys(c.records)}));
   return {state:split.state,manifest:{...manifest,version:2,chunks:list},writes,deletes};
  }
  const days=new Map();
  for(const [k,r] of Object.entries(split.archive.records)){
   if(!Number.isSafeInteger(r.scheduled)||r.scheduled<0)return invalid();
   const day=Math.floor(r.scheduled/DAY);if(!days.has(day))days.set(day,[]);days.get(day).push([k,r]);
  }
  for(const [day,rows] of days)for(let i=0;i<rows.length;i+=ARCHIVE_CHUNK_SIZE){
   const id=day+":"+(i/ARCHIVE_CHUNK_SIZE),records=Object.fromEntries(rows.slice(i,i+ARCHIVE_CHUNK_SIZE)),prior=previous.chunks.get(id);
   const chunk=prior&&exact(prior.records,records)?prior:{version:1,id,generation:state.revision,records};
   chunks.set(id,chunk);if(chunk!==prior)writes.set(archiveChunkKey(id),chunk);
  }
 }
 for(const id of previous.chunks.keys())if(!chunks.has(id))deletes.add(archiveChunkKey(id));
 return {state:split.state,manifest:manifest?{...manifest,version:2,chunks:[...chunks.values()].map(c=>({id:c.id,generation:c.generation,keys:Object.keys(c.records)}))}:null,writes,deletes};
}
// Emergency export also preserves unreferenced blocks if a manifest is damaged.
export function readRawArchiveEntries(store,done){
 const req=store.getAllKeys();req.onsuccess=()=>{
  const keys=req.result.filter(k=>typeof k==="string"&&(k===FLIGHT_ARCHIVE_KEY||k.startsWith(ARCHIVE_CHUNK_PREFIX))),entries=new Map();
  if(!keys.length){done({});return;}
  for(const key of keys){const get=store.get(key);get.onsuccess=()=>{entries.set(key,get.result??null);if(entries.size===keys.length)done(Object.fromEntries(keys.map(k=>[k,entries.get(k)])));};}
 };
}
