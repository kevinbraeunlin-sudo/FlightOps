// Browser-side airport data and real-world METAR cache. No API credentials, no server.
import {airportDetailsAsync} from "./airportClient.js";
import {readInfrastructure} from "./infrastructureClient.js";
import {readNativePackage,cachedNativePackage,admittedNativeStands,usesAdmittedNative,NATIVE_OPERATIONAL_KIND} from "./nativePackageStore.js";
import {inspectActivationPack} from "./airportActivation.js";
import {prepareAirportForRoute} from "./routeAirportPreflight.js";
import {applyStandCodeOverrides} from "./standCodes.js";
import {standCatalog} from "./gatePlanning.js";
import {parseMetar} from "./runwayPlanning.js";
import {createLocalDispatchLoader,dispatchAirports} from "./localDispatchEnvironment.js";
const runways={},winds={},stands={},ground={},standChecked=new Map(),requested=new Map(),pending=new Set();
let revision=0,dataRevision=0;
// Weather refreshes do not invalidate a replay using an immutable weather snapshot.
// A changed local airport package/catalogue still invalidates the result.
export function flightEnvironment(wall=Date.now(),profile=null,runtime=null){const base={speedBasedDefault:true,requireMappedArrival:true,persistAssignments:true,followingTraffic:true,taxiDynamicsVersion:1,dynamicTaxiRouting:true,runwayOccupancy:true,runwayHolding:true,junctionReservations:true,corridorReservations:true,rotationStandFeasibility:true,stableRunwayFlow:true,runways:{...runways},winds:{...winds},stands:Object.fromEntries(Object.entries(stands).map(([id,list])=>[id,applyStandCodeOverrides(list,profile,Number(id))])),ground:{...ground},wall};
 if(!usesAdmittedNative(profile,runtime))return base;
 base.ground={};base.stands={};base.runways={};
 const airports=dispatchAirports({...profile,runtimeAirports:runtime?.scenario?.mappedAirports}),packages=[];
 for(const a of airports){const item=cachedNativePackage(a);if(!item)continue;packages.push(item);base.ground[a.id]=item.candidate.pack;base.stands[a.id]=admittedNativeStands(item);base.runways[a.id]=item.candidate.runways;}
 return {...base,nativeValidation:{kind:NATIVE_OPERATIONAL_KIND,packages}};
}
export function environmentRevision(){return revision;}
export function dispatchDataRevision(){return dataRevision;}
const local=createLocalDispatchLoader({
 ready:a=>standChecked.has(a.id)&&Object.hasOwn(runways,a.id),
 load:async a=>{
  const [cached,details]=await Promise.all([readInfrastructure(a),Object.hasOwn(runways,a.id)?Promise.resolve(null):airportDetailsAsync(a.id)]);
  // A failed IndexedDB read is different from a confirmed absent package.
  // Never consume an elapsed flight on the basis of an unread cache.
  if(!cached.data&&!cached.persistent)throw Error("Cannot read local infrastructure for "+(a.icao||a.ident));
  if(!Object.hasOwn(runways,a.id)&&!details)throw Error("Cannot load runway catalogue for "+(a.icao||a.ident));
  let changed=!standChecked.has(a.id);
  if(cached.data){
   const list=standCatalog(cached.data,a.icao||a.ident);
   changed=changed||ground[a.id]?.fetchedAt!==cached.data.fetchedAt||JSON.stringify(stands[a.id])!==JSON.stringify(list);
   if(changed||!ground[a.id]){ground[a.id]=cached.data;stands[a.id]=list;}
  }else if(ground[a.id]){delete ground[a.id];delete stands[a.id];changed=true;}
  if(details){runways[a.id]=details.runways||[];changed=true;}
  standChecked.set(a.id,Date.now());
  if(changed){revision++;dataRevision++;}
 }
});
export function localFlightEnvironmentReady(profile){return local.ready(dispatchAirports(profile));}
export async function ensureLocalFlightEnvironment(profile,onChange=()=>{},runtime=null){
 try{if(usesAdmittedNative(profile,runtime)){for(const a of dispatchAirports(profile))await readNativePackage(a);}
 else await local.ensure(dispatchAirports(profile));}finally{onChange(revision);}
}
export async function refreshFlightEnvironment(airports,onChange=()=>{}){
 const unique=[...new Map(airports.filter(Boolean).map(a=>[a.id,a])).values()];
 const due=a=>Date.now()-(standChecked.get(a.id)||0)>=(Object.hasOwn(stands,a.id)?10*60000:60000);
 const queue=unique.filter(a=>!pending.has(a.id)&&(!Object.hasOwn(runways,a.id)||Date.now()-(requested.get(a.id)||0)>=10*60000||due(a))).sort((a,b)=>(standChecked.get(a.id)||0)-(standChecked.get(b.id)||0)).slice(0,30);
 // Three concurrent requests at most within each refresh; the app does not run overlapping refreshes.
 await Promise.all(Array.from({length:Math.min(3,queue.length)},async()=>{while(queue.length){
 const a=queue.shift();if(!a||pending.has(a.id))continue;pending.add(a.id);try{
 try{await local.one(a,due(a));onChange(revision);}catch{continue;}
 if(Date.now()-(requested.get(a.id)||0)>=10*60000){requested.set(a.id,Date.now());const icao=(a.icao||a.ident||"").toUpperCase();if(/^[A-Z]{4}$/.test(icao)&&globalThis.navigator?.onLine!==false){
 try{const response=await fetch("https://datamask.org/api/v1/metar/"+icao,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error("METAR unavailable");const data=await response.json(),wind=parseMetar(data.raw,icao,Date.now());if(wind){winds[a.id]=wind;revision++;onChange(revision);}}catch{}
 }}
 }finally{pending.delete(a.id);}
 }}));
}

export async function loadDeliveryInfrastructure(airport,native=false){
 if(native)return (await readNativePackage(airport)).candidate.pack;
 const cached=await readInfrastructure(airport);
 if(!cached.data)throw Error("Download homebase infrastructure before selecting a delivery stand.");
 const list=standCatalog(cached.data,airport.icao||airport.ident);ground[airport.id]=cached.data;stands[airport.id]=list;standChecked.set(airport.id,Date.now());revision++;dataRevision++;
 return cached.data;
}

// Schedule preflight reads verified local geometry only. Opening a route
// commits the network first; the network queue exclusively owns automatic
// X-Plane acquisition. Never download an unrelated airport during editing.
export async function prepareRouteAirport(airport,onProgress=()=>{},native=false){
 if(native){const item=await readNativePackage(airport);return admittedNativeStands(item);}
 try{return await prepareAirportForRoute(airport,{
  hydrate:async()=>{await local.one(airport,true);},
  ground:()=>ground[airport.id],runways:()=>runways[airport.id],
  allowDownload:false,inspect:inspectActivationPack,onProgress
 });}finally{onProgress("");}
}
