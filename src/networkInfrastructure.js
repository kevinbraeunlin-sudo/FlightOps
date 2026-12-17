// Route opening requests infrastructure independently of flight scheduling.
import {requestXpSource} from "./xpSourceAcquisition.js";
import {airportDetailsAsync} from "./airportClient.js";
import {publishedPackCodes,packAvailability} from "./staticInfrastructure.js";
import {standCatalog} from "./gatePlanning.js";
import {standCapacityCoverage} from "./standCodes.js";
import {groundReadiness} from "./groundReadiness.js";
import {cacheMatches} from "./airportInfrastructure.js";
import {protectNetworkAirports,readInfrastructure,downloadInfrastructure,infrastructureWaitMs} from "./infrastructureClient.js";
export function networkAirportIds(homebase,routes=[],openedRoutes=[]){
 const ids=[homebase?.id];for(const r of routes){if(r&&r.enabled!==false)ids.push(r.originAirportId??r.origin?.id,r.destinationAirportId??r.destination?.id);}
 for(const r of openedRoutes){if(r)ids.push(r.origin?.id,r.destination?.id);}
 return [...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
}
let desired=[],generation=0,running=false,timer=null,attempted=new Set(),statuses=new Map(),listeners=new Set(),waiting=new Map();let lastIndexCheck=0;
const xpStatuses=new Map();
export function networkStatus(id){const s=statuses.get(id),xp=xpStatuses.get(id);return s||xp?{...s,xp}:null;}
function xpUpdate(id,value){xpStatuses.set(id,value);for(const fn of listeners)fn(id);}
export function subscribeNetworkStatus(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
function update(id,state,message=""){statuses.set(id,{state,message});for(const fn of listeners)fn(id);}
function loaded(id,data,persistent,airport){
 const g=groundReadiness(data),c=standCapacityCoverage(standCatalog(data,airport.icao||airport.ident));update(id,g.usable?"ready":"partial",(persistent?"Stored locally":"Session only")+" · "+g.connectedStands+"/"+g.stands+" stands connected in both directions"+(g.usable?"":" · Ground routing incomplete")+" · Capacity "+c.known+"/"+c.total+" (package)");
}
function later(ms){clearTimeout(timer);timer=setTimeout(pump,ms);}
async function pump(){
 if(running||!desired.length||navigator.onLine===false||document.visibilityState==="hidden")return;
 const id=desired.find(id=>!attempted.has(id));if(id===undefined){if(!waiting.size)return;const delay=Math.max(0,lastIndexCheck+600000-Date.now());if(delay){later(delay+100);return;}running=true;lastIndexCheck=Date.now();try{const codes=await publishedPackCodes({force:true});for(const [key,a] of waiting){if(desired.includes(key)&&packAvailability(a,codes)==="available"){waiting.delete(key);attempted.delete(key);update(key,"queued","Package now published");}}}finally{running=false;if(desired.some(x=>!attempted.has(x)))later(1000);else if(waiting.size)later(600000);}return;}
 const wait=infrastructureWaitMs();if(wait){later(wait+100);return;}
 const token=generation;running=true;let airport=null;
 try{
  update(id,"checking");const details=await airportDetailsAsync(id);
  if(token!==generation||!desired.includes(id))return;
  if(!details){attempted.add(id);update(id,"error","Airport not found in current catalog");return;}
  const a=details.airport;airport=a;
  // An existing operational package should not hold up the newly opened airport.
  const cached=await readInfrastructure(a);
  if(token!==generation||!desired.includes(id))return;
  if(cacheMatches(cached.data,a)){waiting.delete(id);attempted.add(id);loaded(id,cached.data,cached.persistent,a);return;}
  let xp=null;
  try{xp=await requestXpSource(a,message=>{if(desired.includes(id))xpUpdate(id,{status:message.startsWith("Validating ")?"validating":"downloading",reason:message});});if(desired.includes(id))xpUpdate(id,{status:xp.status,summary:xp.summary,persistent:xp.persistent,validation:xp.validation,reason:xp.validation?.reason??xp.reason});}catch(e){if(desired.includes(id))xpUpdate(id,{status:"error",reason:String(e?.message||e)});}
  if(token!==generation||!desired.includes(id))return;
  // New X-Plane airports stay staged until admission. Do not fetch a second, legacy layout automatically.
  if(xp?.status==="staged"){waiting.delete(id);attempted.add(id);update(id,xp.validation?.status==="audited"?"staged":"error",xp.validation?.status==="audited"?"Local audit complete · live admission pending":xp.validation?.reason??"Airport validation incomplete");return;}
  if(navigator.onLine===false||document.visibilityState==="hidden"){update(id,"queued");return;}
  update(id,"downloading");const result=await downloadInfrastructure(a,message=>{if(desired.includes(id))update(id,"downloading",message);});
  if(desired.includes(id)){waiting.delete(id);attempted.add(id);loaded(id,result.data,result.persistent,a);}
 }catch(e){if(desired.includes(id)){if(e?.busy){update(id,"queued");}else{if(e?.unavailable&&airport)waiting.set(id,airport);attempted.add(id);update(id,e?.unavailable?"unavailable":"error",e?.message||String(e));}}}
 finally{running=false;if(desired.some(x=>!attempted.has(x)))later(Math.max(1000,infrastructureWaitMs()+100));else if(waiting.size)later(600000);}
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
