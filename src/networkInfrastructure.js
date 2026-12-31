// Route opening requests infrastructure independently of flight scheduling.
import {requestXpSource} from "./xpSourceAcquisition.js";
import {airportAdmission} from "./airportAdmission.js";
import {readNativePackage} from "./nativePackageStore.js";
import {airportDetailsAsync} from "./airportClient.js";
import {protectNetworkAirports} from "./infrastructureClient.js";
export function setupHubAirportId(draft,candidateId){
 return draft?.step==="review"?draft.homebase?.id??null:draft?.step==="homebase"?candidateId??null:null;
}
export function networkAirportIds(homebase,routes=[],openedRoutes=[],setupHubId=null){
 const ids=[homebase?.id,setupHubId];for(const r of routes){if(r&&r.enabled!==false)ids.push(r.originAirportId??r.origin?.id,r.destinationAirportId??r.destination?.id);}
 for(const r of openedRoutes){if(r)ids.push(r.origin?.id,r.destination?.id);}
 return [...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
}
let desired=[],setupOnlyId=null,generation=0,running=false,timer=null,attempted=new Set(),statuses=new Map(),listeners=new Set(),waiting=new Map();let lastIndexCheck=0;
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
export async function acquireNetworkGroundSource(airport,request=requestXpSource,progress=()=>{},onSource=()=>{},options){
 return request(airport,progress,onSource,options);
}
const xpStatuses=new Map();
export function networkStatus(id){const s=statuses.get(id),xp=xpStatuses.get(id);return s||xp?{...s,xp}:null;}
function xpUpdate(id,value){xpStatuses.set(id,value);for(const fn of listeners)fn(id);}
export function subscribeNetworkStatus(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
function update(id,state,message=""){statuses.set(id,{state,message});for(const fn of listeners)fn(id);}
function later(ms){clearTimeout(timer);timer=setTimeout(pump,ms);}
async function pump(){
 if(running||!desired.length||document.visibilityState==="hidden")return;
 let id=desired.find(id=>!attempted.has(id));
 if(id===undefined){
  if(!waiting.size||navigator.onLine===false)return;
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
  const current=()=>token===generation&&desired.includes(id);
  const offline=navigator.onLine===false;
  const waitOffline=()=>{attempted.add(id);update(id,"offline","Offline · connect to prepare X-Plane data");};
  const sourceProgress=message=>{if(current())xpUpdate(id,{...xpStatuses.get(id),status:message.startsWith("Validating ")?"validating":"downloading",reason:message});};
  const sourceReady=source=>{if(current())xpUpdate(id,{status:"verified",summary:source.summary,reason:"Verified X-Plane source · operational admission separate"});};
  const sourceResult=xp=>{if(current())xpUpdate(id,{status:xp.status,summary:xp.summary,persistent:xp.persistent,validation:xp.validation,reason:xp.validation?.reason??xp.reason});};
  if(airportAdmission.isAdmitted(a)){
   try{update(id,"downloading","Loading admitted X-Plane package");await readNativePackage(a,{download:!offline});if(!current())return;waiting.delete(id);attempted.add(id);update(id,"ready","Verified native X-Plane package ready");
    // Full raw source for markings/pavement is independent of operational readiness.
    if(!offline)try{sourceResult(await requestXpSource(a,sourceProgress,sourceReady,{audit:false}));}catch(e){sourceResult({status:"error",reason:String(e?.message||e)});}
   }
   catch(e){if(!current())return;if(offline){waitOffline();return;}attempted.add(id);waiting.set(id,a);lastIndexCheck=Date.now();update(id,"error",String(e?.message||e));}
   return;
  }
  if(offline){waitOffline();return;}
  // Selected founding hub or committed network airport, never camera browsing.
  // Source acquisition does NOT replace legacy cache or activate a new pack.
  const previewOnly=id===setupOnlyId;
  let xp=null;
  try{xp=await acquireNetworkGroundSource(a,requestXpSource,sourceProgress,sourceReady,{audit:!previewOnly});sourceResult(xp);}catch(e){xp={status:"error",reason:String(e?.message||e)};sourceResult(xp);}
  if(token!==generation||!desired.includes(id))return;
  const outcome=previewOnly&&xp?.status==="staged"?{state:"staged",message:"X-Plane source verified · operational admission pending",retry:false}:xpNetworkOutcome(xp);
  attempted.add(id);
  if(outcome.retry){if(!waiting.size)lastIndexCheck=Date.now();waiting.set(id,a);}else waiting.delete(id);
  update(id,outcome.state,outcome.message+" · No automatic legacy fallback");
 }catch(e){if(token===generation&&desired.includes(id)){attempted.add(id);update(id,"error",e?.message||String(e));}}
 finally{running=false;if(desired.some(x=>!attempted.has(x)))later(1000);else if(waiting.size&&navigator.onLine!==false)later(Math.max(1000,lastIndexCheck+XP_SOURCE_RETRY_MS-Date.now()));}
}
export function syncNetworkInfrastructure(homebase,routes=[],openedRoutes=[],setupHubId=null){
 const committed=networkAirportIds(homebase,routes,openedRoutes),ids=networkAirportIds(homebase,routes,openedRoutes,setupHubId);
 const nextSetupOnly=ids.includes(setupHubId)&&!committed.includes(setupHubId)?setupHubId:null;
 // An admitted package stays valid when the confirmed founding hub becomes
 // the committed network. A previously source-only preview is not an audit.
 const needsAudit=setupOnlyId!=null&&nextSetupOnly!==setupOnlyId&&committed.includes(setupOnlyId)&&statuses.get(setupOnlyId)?.state!=="ready"?setupOnlyId:null;
 if(JSON.stringify(ids)===JSON.stringify(desired)&&needsAudit==null){if(setupOnlyId!==nextSetupOnly)protectNetworkAirports(committed);setupOnlyId=nextSetupOnly;return;}
 generation++;setupOnlyId=nextSetupOnly;desired=ids;attempted=new Set([...attempted].filter(id=>ids.includes(id)));protectNetworkAirports(committed);
 if(needsAudit!=null){attempted.delete(needsAudit);update(needsAudit,"queued");}
 for(const id of [...statuses.keys()])if(!ids.includes(id))statuses.delete(id);
 for(const id of [...xpStatuses.keys()])if(!ids.includes(id))xpStatuses.delete(id);
 for(const id of [...waiting.keys()])if(!ids.includes(id))waiting.delete(id);
 for(const id of ids)if(!statuses.has(id))update(id,"queued");
 clearTimeout(timer);if(ids.length)later(1500);
}
export function retryNetworkAirport(id){if(!desired.includes(id))return;waiting.delete(id);attempted.delete(id);update(id,"queued");later(1000);}
export function resumeNetworkInfrastructure(){if(!desired.length)return;if(navigator.onLine!==false)for(const id of desired)if(statuses.get(id)?.state==="offline"||statuses.get(id)?.state==="ready"&&!xpStatuses.has(id)){attempted.delete(id);update(id,"queued");}later(1000);}
