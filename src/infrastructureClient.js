import {repairStandConnections} from "./standConnectionRepairs.js";
// Independent cache; never part of save schema or startup preload.
import {createDatabaseConnection} from "./databaseConnection.js";
import {cacheMatches,evictionKeys} from "./airportInfrastructure.js";
const DB="flightops-infrastructure",STORE="airports",memory=new Map();
let active=null,lastRequest=0,nextAllowed=0;
let protectedIds=[];
const infrastructureListeners=new Set();
export function subscribeInfrastructureChanges(fn){infrastructureListeners.add(fn);return ()=>{infrastructureListeners.delete(fn);};}
function notifyInfrastructureChanged(id){for(const fn of infrastructureListeners)try{fn(id);}catch{}}
export function protectNetworkAirports(ids){protectedIds=[...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];}
export function infrastructureWaitMs(){return Math.max(0,Math.max(nextAllowed,lastRequest+10000)-Date.now());}
const connection=createDatabaseConnection({name:DB,version:1,upgrade:db=>{if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:"airportId"});}});
function remember(d){memory.delete(d.airportId);memory.set(d.airportId,d);for(const id of evictionKeys([...memory.values()],d.airportId,protectedIds))memory.delete(id);}
export async function readInfrastructure(a){const m=memory.get(a.id);if(cacheMatches(m,a))return {data:repairStandConnections(m,a.icao||a.ident||a.gps),persistent:false};try{const tx=await connection.start(STORE);const d=await new Promise((resolve,reject)=>{const req=tx.objectStore(STORE).get(a.id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});return cacheMatches(d,a)?{data:repairStandConnections(d,a.icao||a.ident||a.gps),persistent:true}:{data:null,persistent:true};}catch{return {data:null,persistent:false};}}
async function persist(d){const tx=await connection.start(STORE,"readwrite");await new Promise((resolve,reject)=>{const store=tx.objectStore(STORE),req=store.getAll();req.onsuccess=()=>{for(const id of evictionKeys(req.result,d.airportId,protectedIds))store.delete(id);store.put(d);};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("Cache write failed"));tx.onerror=()=>{};});}
export async function downloadInfrastructure(a,onProgress=()=>{}){
 if(navigator.onLine===false)throw Error("Offline — connect to download new infrastructure");
 if(active){if(active.id===a.id)return active.promise;throw Object.assign(Error("Another airport download is in progress"),{busy:true});}
 const wait=Math.max(nextAllowed,lastRequest+10000)-Date.now();if(wait>0)throw Object.assign(Error("Please try again in "+Math.ceil(wait/1000)+" seconds."),{busy:true});
 lastRequest=Date.now();
 const promise=(async()=>{const result=await new Promise((resolve,reject)=>{const w=new Worker(new URL("./infrastructureWorker.js",import.meta.url),{type:"module"});const finish=(error,data)=>{clearTimeout(timer);w.terminate();error?reject(error):resolve(data);};const timer=setTimeout(()=>finish(Error("Infrastructure request timed out")),65000);w.onmessage=({data})=>{if(typeof data.progress==="string"){onProgress(data.progress);return;}if(data.ok)finish(null,data.result);else{if(!data.unavailable)nextAllowed=Math.max(nextAllowed,Date.now()+Math.max(30000,Number(data.cooldownMs)||0));finish(Object.assign(Error(data.error),{unavailable:!!data.unavailable,cooldownMs:Number(data.cooldownMs)||0}));}};w.onerror=e=>finish(Error(e.message||"Infrastructure worker failed"));w.onmessageerror=()=>finish(Error("Infrastructure response could not be decoded"));w.postMessage({id:a.id,lat:a.lat,lng:a.lng,type:a.type,icao:a.icao,ident:a.ident,gps:a.gps,baseURL:new URL(import.meta.env.BASE_URL,document.baseURI).href});});
 try{await persist(result);memory.delete(result.airportId);return {data:result,persistent:true};}catch{remember(result);return {data:result,persistent:false};}})();
 active={id:a.id,promise};try{const result=await promise;notifyInfrastructureChanged(a.id);return result;}catch(e){if(!e?.unavailable)nextAllowed=Math.max(nextAllowed,Date.now()+30000);throw e;}finally{if(active?.promise===promise)active=null;}
}
