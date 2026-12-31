// Source-only cache, never an operational airport admission.
import {parseAirport,previewXpAirport} from "./xplanePreview.js";
import {createDatabaseConnection} from "./databaseConnection.js";
import {xpMapFromPreview} from "./xpMapGeometry.js";
import {validateXpAirport} from "./xpAirportValidation.js";
const LIMIT=12*1024*1024,ICAO=/^[A-Z][A-Z0-9]{3}$/;
export function xpAirportCode(a){return [a?.icao,a?.ident,a?.gps].find(c=>typeof c==="string"&&ICAO.test(c))??null;}
export function normalizeXpSourceIndex(raw){
 if(raw?.schema!==1||!Array.isArray(raw.airports)||raw.airports.length>30000)throw Error("Invalid X-Plane source index");
 const entries=new Map();
 for(const e of raw.airports){
  if(!ICAO.test(e.icao)||entries.has(e.icao)||![e.icao+".dat",e.icao+"/"+e.icao+".dat"].includes(e.path)||e.status!=="staged"||!/^[a-f0-9]{40}$/.test(e.gitBlobSha)||![1130,1200].includes(e.format))throw Error("Invalid X-Plane source index entry");
  entries.set(e.icao,{...e});
 }return entries;
}
const verifiedMaps=new WeakMap(),mapCache=new Map(),mapListeners=new Set();
export const verifiedXpMap=source=>verifiedMaps.get(source)??null;
export function subscribeXpMap(fn){mapListeners.add(fn);return ()=>mapListeners.delete(fn);}
function publishMap(source){const map=verifiedMaps.get(source);if(!map)return;const old=mapCache.get(source.icao);mapCache.delete(source.icao);mapCache.set(source.icao,map);if(mapCache.size>12)mapCache.delete(mapCache.keys().next().value);if(old?.sourceSha!==map.sourceSha)for(const fn of mapListeners)fn(map.airportId);}
export async function verifyXpSourceBytes(bytes,entry,airport){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>LIMIT)throw Error("Invalid X-Plane source size");
 const header=new TextEncoder().encode("blob "+bytes.length+"\0"),input=new Uint8Array(header.length+bytes.length);
 input.set(header);input.set(bytes,header.length);
 const sha=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-1",input)),x=>x.toString(16).padStart(2,"0")).join("");
 if(sha!==entry.gitBlobSha)throw Error("X-Plane source checksum mismatch");
 const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes),lines=raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s));
 if(first<0||last<=first||lines.slice(first+1,last).some(s=>/^1\s/.test(s)))throw Error("Expected one complete airport source");
 const parsed=parseAirport(lines.slice(first,last),entry.format),code=xpAirportCode(airport);
 if(code!==entry.icao||(parsed.metadata?.icao_id||parsed.metadata?.icao_code||parsed.ident)!==code)throw Error("X-Plane airport identity mismatch");
 const preview=previewXpAirport(parsed,airport.id,{icao:code,lat:airport.lat,lng:airport.lng});
 const result={icao:code,raw,gitBlobSha:sha,format:entry.format,summary:{runways:parsed.runways.length,stands:parsed.stands.length,edges:parsed.edges.length,issues:parsed.issues.length},eligibleForProduction:false};
 verifiedMaps.set(result,xpMapFromPreview(airport.id,parsed,preview,sha));return result;
}
async function boundedResponse(url,fetcher,limit){
 const res=await fetcher(url,{cache:"no-cache",signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error("X-Plane HTTP "+res.status);
 if(Number(res.headers.get("content-length"))>limit)throw Error("X-Plane source too large");
 const reader=res.body?.getReader();
 if(!reader){const bytes=new Uint8Array(await res.arrayBuffer());if(bytes.length>limit)throw Error("X-Plane source too large");return bytes;}
 const chunks=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error("X-Plane source too large");}chunks.push(value);}
 const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return bytes;
}
export function createXpSourceRequester({baseURL,fetcher=fetch,read=async()=>null,write=async()=>false,validate=null}){
 let index=null,indexAt=0,indexTask=null;const pending=new Map(),session=new Map();
 async function entries(){
  if(index&&Date.now()-indexAt<60000)return index;
  if(!indexTask)indexTask=(async()=>{const bytes=await boundedResponse(new URL("xplane-preview/index.json",baseURL),fetcher,2*1024*1024);index=normalizeXpSourceIndex(JSON.parse(new TextDecoder().decode(bytes)));indexAt=Date.now();return index;})().finally(()=>{indexTask=null;});
  return indexTask;
 }
 async function staged(source,airport,progress,persistent,sourceReady,state){
  sourceReady(source);
  const result={...source,status:"staged",persistent};
  if(validate&&state.audit){try{result.validation=await validate(airport,source,progress);}catch(e){result.validation={status:"error",reason:String(e?.message??e),productionReady:false};}}
  return result;
 }
 function request(airport,progress=()=>{},onSource=()=>{},{audit=true}={}){
  const code=xpAirportCode(airport);if(!code)return Promise.resolve({status:"unavailable",reason:"No ICAO identity"});
  if(pending.has(code)){const p=pending.get(code);p.audit ||= audit;p.listeners.add(progress);p.sources.add(onSource);if(p.last)progress(p.last);if(p.source){try{onSource(p.source);}catch{}}return p.task;}
  const state={audit,listeners:new Set([progress]),sources:new Set([onSource]),last:"",source:null,task:null};
  const sourceReady=source=>{state.source=source;for(const fn of state.sources){try{fn(source);}catch{}}};
  const notify=message=>{state.last=message;for(const listener of state.listeners){try{listener(message);}catch{}}};
  const task=(async()=>{
   notify("Checking "+code+" source catalogue…");
   const entry=(await entries()).get(code);
   if(!entry)return {icao:code,status:"not-published",reason:"X-Plane source not published; server-side extraction required"};
   notify("Checking "+code+" local source…");
   const cached=session.get(code)??await read(code);
   if(cached?.gitBlobSha===entry.gitBlobSha&&cached.eligibleForProduction===false){
    try{const source=await verifyXpSourceBytes(new TextEncoder().encode(cached.raw),entry,airport);return staged(source,airport,notify,!session.has(code),sourceReady,state);}catch{}
   }
   notify("Downloading X-Plane source "+code+"…");
   const bytes=await boundedResponse(new URL("xplane-preview/"+entry.path,baseURL),fetcher,LIMIT);
   notify("Verifying "+code+" source…");
   const source=await verifyXpSourceBytes(bytes,entry,airport);
   let persistent=false;try{persistent=await write(source);}catch{}
   if(!persistent)session.set(code,source);else session.delete(code);
   return staged(source,airport,notify,persistent,sourceReady,state);
  })().finally(()=>pending.delete(code));
  state.task=task;pending.set(code,state);return task;
 }return {request};
}
const DB=createDatabaseConnection({name:"flightops-xplane-source",version:1,upgrade:db=>db.createObjectStore("sources",{keyPath:"icao"})});
async function read(code){try{const tx=await DB.start("sources");return await new Promise((resolve,reject)=>{const req=tx.objectStore("sources").get(code);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}catch{return null;}}
async function write(source){const tx=await DB.start("sources","readwrite");return new Promise((resolve,reject)=>{tx.objectStore("sources").put(source);tx.oncomplete=()=>resolve(true);tx.onabort=()=>reject(tx.error);tx.onerror=()=>{};});}
let requester;
// Cache-only map lookup. The network queue owns every download.
export async function readCachedXpMap(airport){
 const code=xpAirportCode(airport),existing=mapCache.get(code);if(existing?.airportId===airport.id)return existing;
 const saved=await read(code);if(!saved||saved.eligibleForProduction!==false||!/^[a-f0-9]{40}$/.test(saved.gitBlobSha))return null;
 try{const source=await verifyXpSourceBytes(new TextEncoder().encode(saved.raw),{icao:code,format:saved.format,gitBlobSha:saved.gitBlobSha},airport);publishMap(source);return verifiedMaps.get(source);}catch{return null;}
}
export function requestXpSource(airport,progress,onSource,options){
 requester??=createXpSourceRequester({baseURL:new URL(import.meta.env.BASE_URL,document.baseURI),read,write,validate:validateXpAirport});
 return requester.request(airport,progress,source=>{publishMap(source);onSource?.(source);},options);
}
