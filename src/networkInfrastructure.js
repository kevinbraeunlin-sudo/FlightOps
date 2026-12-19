// Route opening requests infrastructure independently of flight scheduling.
import {requestXpSource} from "./xpSourceAcquisition.js";
import {airportDetailsAsync} from "./airportClient.js";
import {standCatalog} from "./gatePlanning.js";
import {standCapacityCoverage} from "./standCodes.js";
import {groundReadiness} from "./groundReadiness.js";
import {cacheMatches} from "./airportInfrastructure.js";
import {protectNetworkAirports,readInfrastructure} from "./infrastructureClient.js";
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
const xpStatuses=new Map();
export function networkStatus(id){const s=statuses.get(id),xp=xpStatuses.get(id);return s||xp?{...s,xp}:null;}
function xpUpdate(id,value){xpStatuses.set(id,value);for(const fn of listeners)fn(id);}
export function subscribeNetworkStatus(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
function update(id,state,message=""){statuses.set(id,{state,message});for(const fn of listeners)fn(id);}
function loaded(id,data,persistent,airport){
 const g=groundReadiness(data),c=standCapacityCoverage(standCatalog(data,airport.icao||airport.ident));update(id,g.usable?"ready":"partial",(data.source==="x-plane-apt.dat"?"X-Plane":"Existing legacy package")+" · "+(persistent?"Stored locally":"Session only")+" · "+g.connectedStands+"/"+g.stands+" stands connected in both directions"+(g.usable?"":" · Ground routing incomplete")+" · Capacity "+c.known+"/"+c.total+" (package)");
}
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
  // An existing operational package should not hold up the newly opened airport.
  const cached=await readInfrastructure(a);
  if(token!==generation||!desired.includes(id))return;
  if(cacheMatches(cached.data,a)){waiting.delete(id);attempted.add(id);loaded(id,cached.data,cached.persistent,a);return;}
  let xp=null;
  try{xp=await requestXpSource(a,message=>{if(desired.includes(id))xpUpdate(id,{status:message.startsWith("Validating ")?"validating":"downloading",reason:message});});if(desired.includes(id))xpUpdate(id,{status:xp.status,summary:xp.summary,persistent:xp.persistent,validation:xp.validation,reason:xp.validation?.reason??xp.reason});}catch(e){xp={status:"error",reason:String(e?.message||e)};if(desired.includes(id))xpUpdate(id,xp);}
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
