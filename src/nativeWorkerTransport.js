import {freezePlainAirportData} from "./immutableAirportData.js";
const KIND="admitted-native-v1",digest=/^[a-f0-9]{64}$/,verified=new WeakSet();
const validId=id=>Number.isSafeInteger(id)&&id>0;
// Call only after nativePackageStore has verified the actual downloaded bytes
// and admission scope. Never infer immutability from a claimed digest.
export function sealVerifiedNativePackage(item){
 if(!freezePlainAirportData([item]))throw Error("Unsupported native package data");
 verified.add(item);return item;
}
// stripped is the existing splitNativeWorkerEnvironment result without ground.
// Mutable callers and non-native environments keep the old full transport.
export function prepareNativeWorkerTransport(original,stripped,previous){
 const fallback=()=>({environment:stripped,nativeDelta:null,next:new Map(),stats:null});
 const v=original?.nativeValidation,wire=stripped?.nativeValidation;
 if(v?.kind!==KIND||wire?.kind!==KIND||!Array.isArray(v.packages)||!v.packages.length||wire.packages?.length!==v.packages.length)return fallback();
 const next=new Map(),entries=[],runways={...stripped.runways};let sent=0;
 for(const [i,item] of v.packages.entries()){
  const c=item?.candidate,id=c?.airportId,metadata=wire.packages[i];
  if(!verified.has(item)||!validId(id)||next.has(id)||!digest.test(item.packageSha)||!Array.isArray(c.runways)||original.ground?.[id]!==c.pack||original.runways?.[id]!==c.runways||metadata?.candidate?.airportId!==id||metadata.packageSha!==item.packageSha)return fallback();
  const entry={airportId:id,packageSha:item.packageSha};
  if(previous.get(id)!==item){entry.metadata=metadata;sent++;}
  entries.push(entry);next.set(id,item);delete runways[id];
 }
 return {environment:{...stripped,runways,nativeValidation:{...wire,packages:[]}},nativeDelta:{version:1,entries},next,stats:{sent,reused:entries.length-sent}};
}
// The ground delta must be applied first. A cached procedure is valid only
// for the exact worker-owned ground object received with that procedure.
export function restoreNativeWorkerTransport(environment,delta,ground,cache){
 if(delta==null){cache.clear();return environment;}
 const fail=()=>{throw Error("Native worker transport mismatch; retry from last saved checkpoint");};
 if(delta.version!==1||!Array.isArray(delta.entries)||!delta.entries.length||environment?.nativeValidation?.kind!==KIND||!Array.isArray(environment.nativeValidation.packages)||environment.nativeValidation.packages.length)return fail();
 const runways={...environment.runways},next=new Map(),packages=[];
 for(const entry of delta.entries){
  const id=entry?.airportId,sha=entry?.packageSha,pack=ground?.[id];
  if(!validId(id)||!digest.test(sha)||next.has(id)||Object.hasOwn(runways,id)||pack?.airportId!==id||pack.source!=="x-plane-apt.dat")return fail();
  let row=cache.get(id);
  if(Object.hasOwn(entry,"metadata")){
   const metadata=entry.metadata,c=metadata?.candidate;
   if(metadata?.packageSha!==sha||c?.airportId!==id||c.icao!==pack.code||Object.hasOwn(c,"pack")||!Array.isArray(c.runways)||!freezePlainAirportData([metadata,pack]))return fail();
   row={sha,pack,metadata};
  }
  if(!row||row.sha!==sha||row.pack!==pack)return fail();
  next.set(id,row);packages.push(row.metadata);runways[id]=row.metadata.candidate.runways;
 }
 cache.clear();for(const [id,row] of next)cache.set(id,row);
 return {...environment,runways,nativeValidation:{...environment.nativeValidation,packages}};
}
