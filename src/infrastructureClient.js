// Independent cache; never part of save schema or startup preload.
import {cacheMatches,evictionKeys} from "./airportInfrastructure.js";
const DB="flightops-infrastructure",STORE="airports",memory=new Map();
let connection,active=null,lastRequest=0,nextAllowed=0;
let protectedIds=[];
export function protectNetworkAirports(ids){protectedIds=[...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];}
export function infrastructureWaitMs(){return Math.max(0,Math.max(nextAllowed,lastRequest+10000)-Date.now());}
function db(){if(!connection)connection=new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:"airportId"});};r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();connection=null;};resolve(r.result);};r.onerror=()=>{connection=null;reject(r.error);};r.onblocked=()=>{connection=null;reject(Error("Infrastructure storage is blocked"));};});return connection;}
function remember(d){memory.delete(d.airportId);memory.set(d.airportId,d);for(const id of evictionKeys([...memory.values()],d.airportId,protectedIds))memory.delete(id);}
export async function readInfrastructure(a){const m=memory.get(a.id);if(cacheMatches(m,a))return {data:m,persistent:false};try{const conn=await db();const d=await new Promise((resolve,reject)=>{const req=conn.transaction(STORE).objectStore(STORE).get(a.id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});return cacheMatches(d,a)?{data:d,persistent:true}:{data:null,persistent:true};}catch{return {data:null,persistent:false};}}
async function persist(d){const conn=await db();await new Promise((resolve,reject)=>{const tx=conn.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.getAll();req.onsuccess=()=>{for(const id of evictionKeys(req.result,d.airportId,protectedIds))store.delete(id);store.put(d);};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("Cache write failed"));tx.onerror=()=>{};});}
export async function downloadInfrastructure(a,onProgress=()=>{}){
 if(navigator.onLine===false)throw Error("Offline — connect to download new infrastructure");
 if(active){if(active.id===a.id)return active.promise;throw Object.assign(Error("Another airport download is in progress"),{busy:true});}
 const wait=Math.max(nextAllowed,lastRequest+10000)-Date.now();if(wait>0)throw Object.assign(Error("Please try again in "+Math.ceil(wait/1000)+" seconds."),{busy:true});
 lastRequest=Date.now();
 const promise=(async()=>{const result=await new Promise((resolve,reject)=>{const w=new Worker(new URL("./infrastructureWorker.js",import.meta.url),{type:"module"});const finish=(error,data)=>{clearTimeout(timer);w.terminate();error?reject(error):resolve(data);};const timer=setTimeout(()=>finish(Error("Infrastructure request timed out")),65000);w.onmessage=({data})=>{if(typeof data.progress==="string"){onProgress(data.progress);return;}if(data.ok)finish(null,data.result);else{if(!data.unavailable)nextAllowed=Math.max(nextAllowed,Date.now()+Math.max(30000,Number(data.cooldownMs)||0));finish(Object.assign(Error(data.error),{unavailable:!!data.unavailable,cooldownMs:Number(data.cooldownMs)||0}));}};w.onerror=e=>finish(Error(e.message||"Infrastructure worker failed"));w.onmessageerror=()=>finish(Error("Infrastructure response could not be decoded"));w.postMessage({id:a.id,lat:a.lat,lng:a.lng,type:a.type,icao:a.icao,ident:a.ident,gps:a.gps,baseURL:new URL(import.meta.env.BASE_URL,document.baseURI).href});});
 try{await persist(result);memory.delete(result.airportId);return {data:result,persistent:true};}catch{remember(result);return {data:result,persistent:false};}})();
 active={id:a.id,promise};try{return await promise;}catch(e){if(!e?.unavailable)nextAllowed=Math.max(nextAllowed,Date.now()+30000);throw e;}finally{if(active?.promise===promise)active=null;}
}
