// Route opening requests infrastructure independently of flight scheduling.
import {requestXpSource} from "./xpSourceAcquisition.js";
import {airportAdmission} from "./airportAdmission.js";
import {readNativePackage} from "./nativePackageStore.js";
import {airportDetailsAsync} from "./airportClient.js";
import {protectNetworkAirports} from "./infrastructureClient.js";
export function networkAirportIds(homebase,routes=[],openedRoutes=[]){
 const ids=[homebase?.id];for(const r of routes){if(r&&r.enabled!==false)ids.push(r.originAirportId??r.origin?.id,r.destinationAirportId??r.destination?.id);}
 for(const r of openedRoutes){if(r)ids.push(r.origin?.id,r.destination?.id);}
 return [...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
}
let desired=[],generation=0,running=false,timer=null,attempted=new Set(),statuses=new Map(),listeners=new Set(),waiting=new Map();let lastIndexCheck=0;
export const XP_SOURCE_RETRY_MS=600000;
// Source acquisition is not operational admission. Missing/failed sources remain blocked.
export function xpNetworkOutcome(xp){
 if(xp?.status==="staged"&&xp.validation?.status==="audited")return {state:"staged",message:"X-Plane audit complete · live admission pending",retry:false};
 if(xp?.status==="not-published")return {state:"unavailable",message:xp.reason||"X-Plane source publication pending",retry:true};
 if(xp?.status==="unavailable")return {state:"unavailable",message:xp.reason||"X-Plane source unavailable",retry:false};
 return {state:"error",message:xp?.validation?.reason??xp?.reason??"X-Plane validation incomplete",retry:true};
}
// The only network acquisition path. requestXpSource verifies its own
// cached bytes against the current source index before auditing.
export async function acquireNetworkGroundSource(airport,request=requestXpSource,progress=()=>{}){
 return request(airport,progress);
}
const xpStatuses=new Map();
export function networkStatus(id){const s=statuses.get(id),xp=xpStatuses.get(id);return s||xp?{...s,xp}:null;}
function xpUpdate(id,value){xpStatuses.set(id,value);for(const fn of listeners)fn(id);}
export function subscribeNetworkStatus(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
function update(id,state,message=""){statuses.set(id,{state,message});for(const fn of listeners)fn(id);}
function later(ms){clearTimeout(timer);timer=setTimeout(pump,ms);}
async function pump(){
 if(running||!desired.length||navigator.onLine===false||document.visibilityState==="hidden")return;
 let id=desired.find(id=>!attempted.has(id));
 if(id===undefined){
  if(!waiting.size)return;
  const delay=Math.max(0,lastIndexCheck+XP_SOURCE_RETRY_MS-Date.now());
  if(delay){later(delay+100);return;}
  lastIndexCheck=Date.now();
  for(const key of waiting.keys())if(desired.includes(key)){attempted.delete(key);update(key,"queued","Retrying X-Plane source");}
  waiting.clear();id=desired.find(id=>!attempted.has(id));if(id===undefined)return;
 }
 const token=generation;running=true;
 try{
  update(id,"checking");const details=await airportDetailsAsync(id);
  if(token!==generation||!desired.includes(id))return;
  if(!details){attempted.add(id);update(id,"error","Airport not found in current catalog");return;}
  const a=details.airport;
  if(airportAdmission.isAdmitted(a)){
   try{update(id,"downloading","Loading admitted X-Plane package");await readNativePackage(a,{download:true});if(token!==generation||!desired.includes(id))return;waiting.delete(id);attempted.add(id);update(id,"ready","Verified native X-Plane package ready");
    // The full published source also supplies pavement and markings absent from
    // the operational package. A display failure must not revoke native readiness.
    try{await requestXpSource(a,undefined,undefined,{audit:false});}catch{}
   }
   catch(e){if(token!==generation||!desired.includes(id))return;attempted.add(id);waiting.set(id,a);lastIndexCheck=Date.now();update(id,"error",String(e?.message||e));}
   return;
  }
  // Owner migration decision: acquire and validate X-Plane for every
  // committed network airport, even when a legacy operational cache exists.
  // Source acquisition does NOT replace that cache or activate a new pack.
  let xp=null;
  try{xp=await acquireNetworkGroundSource(a,requestXpSource,message=>{if(desired.includes(id))xpUpdate(id,{status:message.startsWith("Validating ")?"validating":"downloading",reason:message});});if(desired.includes(id))xpUpdate(id,{status:xp.status,summary:xp.summary,persistent:xp.persistent,validation:xp.validation,reason:xp.validation?.reason??xp.reason});}catch(e){xp={status:"error",reason:String(e?.message||e)};if(desired.includes(id))xpUpdate(id,xp);}
  if(token!==generation||!desired.includes(id))return;
  const outcome=xpNetworkOutcome(xp);
  attempted.add(id);
  if(outcome.retry){if(!waiting.size)lastIndexCheck=Date.now();waiting.set(id,a);}else waiting.delete(id);
  update(id,outcome.state,outcome.message+" · No automatic legacy fallback");
 }catch(e){if(desired.includes(id)){attempted.add(id);update(id,"error",e?.message||String(e));}}
 finally{running=false;if(desired.some(x=>!attempted.has(x)))later(1000);else if(waiting.size)later(Math.max(1000,lastIndexCheck+XP_SOURCE_RETRY_MS-Date.now()));}
}
export function syncNetworkInfrastructure(homebase,routes=[],openedRoutes=[]){
 const ids=networkAirportIds(homebase,routes,openedRoutes);
 if(JSON.stringify(ids)===JSON.stringify(desired))return;
 generation++;desired=ids;attempted=new Set([...attempted].filter(id=>ids.includes(id)));protectNetworkAirports(ids);
 for(const id of [...statuses.keys()])if(!ids.includes(id))statuses.delete(id);
 for(const id of [...xpStatuses.keys()])if(!ids.includes(id))xpStatuses.delete(id);
 for(const id of [...waiting.keys()])if(!ids.includes(id))waiting.delete(id);
 for(const id of ids)if(!statuses.has(id))update(id,"queued");
 clearTimeout(timer);if(ids.length)later(1500);
}
export function retryNetworkAirport(id){if(!desired.includes(id))return;waiting.delete(id);attempted.delete(id);update(id,"queued");later(1000);}
export function resumeNetworkInfrastructure(){if(desired.length)later(1000);}
