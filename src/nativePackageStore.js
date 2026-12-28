import {sealVerifiedNativePackage} from "./nativeWorkerTransport.js";
// Separate native store; never overwrite existing legacy infrastructure.
import {airportAdmission} from "./airportAdmission.js";
import {nativeFleetStandAssignments} from "./nativeFleetAdmission.js";
import {initialPoeStandOccupancy} from "./poeStandOccupancy.js";
import {matchNativeActivation,nativeActivationCandidate} from "./nativeAirportActivation.js";
export const NATIVE_OPERATIONAL_KIND="admitted-native-v1";
const cacheName="flightops-native-activation-v1",items=new Map(),pending=new Map();
export function nativePackagePath(airport){const e=airportAdmission.entryFor(airport);if(!e)throw Error("Native airport not admitted");return "xplane-preview/activation/"+e.packageSha+".json";}
export async function decodeNativePackage(airport,bytes,subtle=globalThis.crypto?.subtle){
 if(!subtle||!(bytes instanceof ArrayBuffer)||bytes.byteLength>20*1024*1024)throw Error("Native package cannot be verified");
 const digest=Array.from(new Uint8Array(await subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
 const e=airportAdmission.entryFor(airport);
 if(!e||digest!==e.packageSha)throw Error("Native package checksum mismatch");
 const candidate=JSON.parse(new TextDecoder().decode(bytes)),checked=nativeActivationCandidate(airport,candidate.sourceSha,candidate.pack,candidate.procedures);
 if(checked.status!=="candidate-ready"||JSON.stringify(checked.combinations)!==JSON.stringify(candidate.combinations)||!matchNativeActivation(candidate,digest,airport,airportAdmission))throw Error("Native procedure scope mismatch");
 return sealVerifiedNativePackage({candidate,packageSha:digest});
}
export function admittedNativeStands(item){
 const c=item.candidate,e=airportAdmission.entryFor({id:c.airportId,icao:c.icao});
 if(!e)return [];
 return c.procedures.filter(p=>e.combinations.some(x=>x.modelId===p.modelId&&x.standId===p.standId&&x.direction==="departure")&&e.combinations.some(x=>x.modelId===p.modelId&&x.standId===p.standId&&x.direction==="arrival")).flatMap(p=>p.arrival.stands.filter(s=>s.id===p.standId));
}
export function cachedNativePackage(airport){const e=airportAdmission.entryFor(airport);return e?items.get(e.packageSha)??null:null;}
export async function readNativePackage(airport,{download=false}={}){
 const e=airportAdmission.entryFor(airport);if(!e)throw Error("Native airport not admitted");
 if(items.has(e.packageSha))return items.get(e.packageSha);
 if(pending.has(e.packageSha))return pending.get(e.packageSha);
 const task=(async()=>{
  const url=new URL(nativePackagePath(airport),new URL(import.meta.env.BASE_URL,document.baseURI)).href;
  let cache=null;try{cache=await globalThis.caches?.open(cacheName);}catch{}
  const saved=await cache?.match(url);
  if(saved){try{const item=await decodeNativePackage(airport,await saved.arrayBuffer());items.set(e.packageSha,item);return item;}catch(err){if(!download)throw err;}}
  if(!download)throw Error(airport.icao+": verified native package not yet local; retry network preparation");
  const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error(airport.icao+": admitted package unavailable");
  const bytes=await response.arrayBuffer(),item=await decodeNativePackage(airport,bytes);
  if(cache)try{await cache.put(url,new Response(bytes,{headers:{"Content-Type":"application/json"}}));}catch{}
  items.set(e.packageSha,item);return item;
 })().finally(()=>pending.delete(e.packageSha));
 pending.set(e.packageSha,task);return task;
}
export function usesAdmittedNative(profile,runtime=null){
 if(runtime)return runtime.scenario?.nativeSourceMode===NATIVE_OPERATIONAL_KIND;
 return !!profile?.homebase&&!profile.dispatch&&airportAdmission.isAdmitted(profile.homebase);
}
export function admittedNativeDelivery(profile,order,action,environment){
 if(environment?.nativeValidation?.kind!==NATIVE_OPERATIONAL_KIND)return null;
 const a=profile.homebase,added=order.fleet.slice(profile.fleet.length),item=environment.nativeValidation.packages.find(p=>p.candidate.airportId===a.id);
 if(profile.dispatch||!added.length||!item||!matchNativeActivation(item.candidate,item.packageSha,a,airportAdmission))throw Error("Native delivery requires verified homebase procedures before operations");
 const assignments=nativeFleetStandAssignments(order),stands=admittedNativeStands(item);
 const expected=added.map(t=>assignments.get(t.id));
 if(action.deliveryStandIds!==undefined&&(!Array.isArray(action.deliveryStandIds)||JSON.stringify(action.deliveryStandIds)!==JSON.stringify(expected)))throw Error("Delivery requires the distinct admitted aircraft stands");
 const occupied=initialPoeStandOccupancy(order,Math.max(...order.fleet.map(t=>t.acquiredAt)),{[a.id]:stands},[],(airportId,s,modelId)=>airportId===a.id&&order.fleet.some(t=>t.modelId===modelId&&assignments.get(t.id)===s.id));
 if(occupied.length!==order.fleet.length||occupied.some(o=>assignments.get(o.aircraftId)!==o.stand.id))throw Error("Native delivery stands or access envelopes conflict");
 return order; // normal POE allocation commits the exact physical parking at start
}
