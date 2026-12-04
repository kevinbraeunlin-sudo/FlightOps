// Browser-side airport data and real-world METAR cache. No API credentials, no server.
import {airportDetailsAsync} from "./airportClient.js";
import {readInfrastructure} from "./infrastructureClient.js";
import {applyStandCodeOverrides} from "./standCodes.js";
import {standCatalog} from "./gatePlanning.js";
import {parseMetar} from "./runwayPlanning.js";
const runways={},winds={},stands={},ground={},standChecked=new Map(),requested=new Map(),pending=new Set();
let revision=0;
export function flightEnvironment(wall=Date.now(),profile=null){return {speedBasedDefault:true,runways:{...runways},winds:{...winds},stands:Object.fromEntries(Object.entries(stands).map(([id,list])=>[id,applyStandCodeOverrides(list,profile,Number(id))])),ground:{...ground},wall};}
export function environmentRevision(){return revision;}
export async function refreshFlightEnvironment(airports,onChange=()=>{}){
 const unique=[...new Map(airports.filter(Boolean).map(a=>[a.id,a])).values()];
 const due=a=>Date.now()-(standChecked.get(a.id)||0)>=(Object.hasOwn(stands,a.id)?10*60000:60000);
 const queue=unique.filter(a=>!pending.has(a.id)&&(!Object.hasOwn(runways,a.id)||Date.now()-(requested.get(a.id)||0)>=10*60000||due(a))).sort((a,b)=>(standChecked.get(a.id)||0)-(standChecked.get(b.id)||0)).slice(0,30);
 // Three concurrent requests at most within each refresh; the app does not run overlapping refreshes.
 await Promise.all(Array.from({length:Math.min(3,queue.length)},async()=>{while(queue.length){
 const a=queue.shift();if(!a||pending.has(a.id))continue;pending.add(a.id);try{
 if(due(a)){standChecked.set(a.id,Date.now());try{const cached=await readInfrastructure(a);if(cached.data){const list=standCatalog(cached.data,a.icao||a.ident);const changed=ground[a.id]?.fetchedAt!==cached.data.fetchedAt||JSON.stringify(stands[a.id])!==JSON.stringify(list);ground[a.id]=cached.data;stands[a.id]=list;if(changed){revision++;onChange(revision);}}else if(ground[a.id]){delete ground[a.id];delete stands[a.id];revision++;onChange(revision);}}catch{}}
 if(!Object.hasOwn(runways,a.id)){try{const d=await airportDetailsAsync(a.id);if(d){runways[a.id]=d.runways||[];revision++;onChange(revision);}}catch{}}
 if(Date.now()-(requested.get(a.id)||0)>=10*60000){requested.set(a.id,Date.now());const icao=(a.icao||a.ident||"").toUpperCase();if(/^[A-Z]{4}$/.test(icao)&&globalThis.navigator?.onLine!==false){
 try{const response=await fetch("https://datamask.org/api/v1/metar/"+icao,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error("METAR unavailable");const data=await response.json(),wind=parseMetar(data.raw,icao,Date.now());if(wind){winds[a.id]=wind;revision++;onChange(revision);}}catch{}
 }}
 }finally{pending.delete(a.id);}
 }}));
}

export async function loadDeliveryInfrastructure(airport){
 const cached=await readInfrastructure(airport);
 if(!cached.data)throw Error("Download homebase infrastructure before selecting a delivery stand.");
 const list=standCatalog(cached.data,airport.icao||airport.ident);ground[airport.id]=cached.data;stands[airport.id]=list;standChecked.set(airport.id,Date.now());revision++;
 return cached.data;
}
