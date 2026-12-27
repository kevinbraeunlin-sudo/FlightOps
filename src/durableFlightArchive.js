// Physical IndexedDB layout only. The public state/backup still contains every
// record. The primary manifest and separate archive share one transaction.
import {createFlightHistoryArchive} from "./flightHistoryArchive.js";
export const FLIGHT_ARCHIVE_KEY="flight-history-archive";
const plain=x=>x!==null&&typeof x==="object"&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const recordsOf=s=>s?.poeOperations?.lifecycle?.records;
const withRecords=(s,records)=>({...s,poeOperations:{...s.poeOperations,lifecycle:{...s.poeOperations.lifecycle,records}}});
function exact(a,b){
 if(Object.is(a,b))return true;
 if(a===null||b===null||typeof a!=="object"||typeof b!=="object")return false;
 const array=Array.isArray(a);
 if(array!==Array.isArray(b)||array&&a.length!==b.length||!array&&(!plain(a)||!plain(b)))return false;
 const ak=Object.keys(a),bk=Object.keys(b);
 return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&exact(a[k],b[k]));
}
const invalid=()=>{throw Error("Invalid local flight archive; download recovery data before retrying");};
// No domain validation here: emergency export must also recover a complete
// physical snapshot when subsequent domain validation fails.
export function hydrateStoredFlightArchive(raw,archive){
 if(!Object.hasOwn(raw,"flightArchive"))return raw.state;
 const m=raw.flightArchive,s=raw.state,live=recordsOf(s),old=archive?.records;
 if(m?.version!==1||archive?.version!==1||!Number.isSafeInteger(s?.revision)||m.revision!==s.revision||
    !Number.isSafeInteger(m.generation)||m.generation<0||m.generation>m.revision||archive.generation!==m.generation||
    !Array.isArray(m.keys)||!Array.isArray(m.archivedKeys)||!m.archivedKeys.length||!plain(live)||!plain(old))return invalid();
 const keys=new Set(m.keys),archived=new Set(m.archivedKeys);
 if(keys.size!==m.keys.length||archived.size!==m.archivedKeys.length||m.keys.some(k=>typeof k!=="string")||
    m.archivedKeys.some(k=>!keys.has(k)||Object.hasOwn(live,k)||!Object.hasOwn(old,k))||
    !exact(Object.keys(old),m.archivedKeys)||!exact(m.keys.filter(k=>archived.has(k)),m.archivedKeys)||
    !exact(Object.keys(live),m.keys.filter(k=>!archived.has(k))))return invalid();
 const records=Object.fromEntries(m.keys.map(k=>[k,archived.has(k)?old[k]:live[k]]));
 return withRecords(s,records);
}
export function splitStoredFlightArchive(state,previousArchive=null){
 const unchanged=()=>({state,manifest:null,archive:null,writeArchive:previousArchive!==null});
 const lifecycle=state?.poeOperations?.lifecycle;
 if(!lifecycle||!plain(lifecycle.records))return unchanged();
 const partition=createFlightHistoryArchive(lifecycle);
 if(!partition.archivedCount)return unchanged();
 const keys=Object.keys(lifecycle.records),live=partition.liveState.records;
 const archivedKeys=keys.filter(k=>!Object.hasOwn(live,k));
 const records=Object.fromEntries(archivedKeys.map(k=>[k,lifecycle.records[k]]));
 if(!Number.isSafeInteger(state.revision)||state.revision<0)return invalid();
 const reuse=previousArchive?.version===1&&Number.isSafeInteger(previousArchive.generation)&&
  previousArchive.generation>=0&&previousArchive.generation<=state.revision&&exact(previousArchive.records,records);
 const archive=reuse?previousArchive:{version:1,generation:state.revision,records};
 return {state:withRecords(state,live),manifest:{version:1,revision:state.revision,generation:archive.generation,keys,archivedKeys},archive,writeArchive:!reuse};
}
// Automatic synchronization may not lose already archived actual milestones
// or booked cash. Explicit undo/new game/import use the full history path.
export function assertArchivedHistoryRetained(previousArchive,nextState){
 if(!previousArchive)return;
 const next=recordsOf(nextState);
 for(const [key,r] of Object.entries(previousArchive.records)){
  const row=next?.[key];
  if(!row||!exact(row.actual,r.actual)||r.settlement!=null&&!exact(row.settlement,r.settlement))
   throw Error("Automatic checkpoint cannot discard archived flight history");
 }
}
