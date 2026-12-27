import {freezePlainAirportData} from "./immutableAirportData.js";
// The persisted signature remains exactly the original FNV-1a over the
// UTF-16 JSON array. Only the immutable ground prefix may be reused.
const OFFSET=2166136261,PRIME=16777619;
const owned=new WeakSet(),prefixes=new WeakMap();
const components=g=>[g.features,g.nodes,g.edges,g.graph];
function hashText(text,hash=OFFSET,start=0,end=text.length){
 for(let i=start;i<end;i++)hash=Math.imul(hash^text.charCodeAt(i),PRIME);
 return hash;
}
// Register only structured-cloned packages received by the simulation worker.
// Direct/local calls keep the old full-content verification and mutability.
export function registerWorkerGroundPackage(pack){
 if(pack&&typeof pack==="object")owned.add(pack);
}
function prefixFor(ground,parts){
 if(!owned.has(ground))return null;
 const old=prefixes.get(ground);
 if(old&&parts.every((part,i)=>Object.is(part,old.parts[i])))return old;
 prefixes.delete(ground);
 if(!freezePlainAirportData(parts))return null;
 const raw=JSON.stringify(parts),length=raw.length-1;
 const entry={parts,length,hash:hashText(raw,OFFSET,0,length)};
 prefixes.set(ground,entry);
 return entry;
}
export function airportGeometrySignature(airportId,ground,runways,native=null){
 const parts=components(ground),prefix=prefixFor(ground,parts);
 if(!prefix){
  const raw=JSON.stringify(native?[...parts,runways,native]:[...parts,runways]);
  return [airportId,raw.length,hashText(raw)>>>0];
 }
 // Replace the prefix's closing bracket with a comma and append the fresh
 // suffix without its opening bracket. No cached runway/procedure hash.
 const suffix=JSON.stringify(native?[runways,native]:[runways]);
 const hash=hashText(suffix,Math.imul(prefix.hash^44,PRIME),1);
 return [airportId,prefix.length+suffix.length,hash>>>0];
}
