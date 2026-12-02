// Shared entry point for homebase and the future persisted route editor.
import {airportDetailsAsync} from "./airportClient.js";
import {cacheMatches} from "./airportInfrastructure.js";
import {protectNetworkAirports,readInfrastructure,downloadInfrastructure,infrastructureWaitMs} from "./infrastructureClient.js";
export function networkAirportIds(homebase,routes=[]){
 const ids=[homebase?.id];for(const r of routes){if(r&&r.enabled!==false)ids.push(r.originAirportId,r.destinationAirportId);}
 return [...new Set(ids.filter(id=>Number.isSafeInteger(id)&&id>0))];
}
let desired=[],generation=0,running=false,timer=null,attempted=new Set(),statuses=new Map(),listeners=new Set();
export function networkStatus(id){return statuses.get(id)||null;}
export function subscribeNetworkStatus(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
function update(id,state,message=""){statuses.set(id,{state,message});for(const fn of listeners)fn(id);}
function later(ms){clearTimeout(timer);timer=setTimeout(pump,ms);}
async function pump(){
 if(running||!desired.length||navigator.onLine===false||document.visibilityState==="hidden")return;
 const id=desired.find(id=>!attempted.has(id));if(id===undefined)return;
 const wait=infrastructureWaitMs();if(wait){later(wait+100);return;}
 const token=generation;running=true;
 try{
  update(id,"checking");const details=await airportDetailsAsync(id);
  if(token!==generation||!desired.includes(id))return;
  if(!details){attempted.add(id);update(id,"error","Airport not found in current catalog");return;}
  const a=details.airport,cached=await readInfrastructure(a);
  if(token!==generation||!desired.includes(id))return;
  if(cacheMatches(cached.data,a)){attempted.add(id);update(id,"ready",cached.persistent?"Infrastructure loaded from local storage":"Infrastructure available for this session");return;}
  if(navigator.onLine===false||document.visibilityState==="hidden"){update(id,"queued");return;}
  update(id,"downloading");const result=await downloadInfrastructure(a,message=>{if(desired.includes(id))update(id,"downloading",message);});
  if(desired.includes(id)){attempted.add(id);update(id,"ready",result.persistent?"Stored on this device":"Available for this session");}
 }catch(e){if(desired.includes(id)){if(e?.busy){update(id,"queued");}else{attempted.add(id);update(id,e?.unavailable?"unavailable":"error",e?.message||String(e));}}}
 finally{running=false;if(desired.some(x=>!attempted.has(x)))later(Math.max(1000,infrastructureWaitMs()+100));}
}
export function syncNetworkInfrastructure(homebase,routes=[]){
 const ids=networkAirportIds(homebase,routes);
 if(JSON.stringify(ids)===JSON.stringify(desired))return;
 generation++;desired=ids;attempted=new Set([...attempted].filter(id=>ids.includes(id)));protectNetworkAirports(ids);
 for(const id of [...statuses.keys()])if(!ids.includes(id))statuses.delete(id);
 for(const id of ids)if(!statuses.has(id))update(id,"queued");
 clearTimeout(timer);if(ids.length)later(1500);
}
export function retryNetworkAirport(id){if(!desired.includes(id))return;attempted.delete(id);update(id,"queued");later(1000);}
export function resumeNetworkInfrastructure(){if(desired.length)later(1000);}
