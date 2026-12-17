// Browser-side airport data and real-world METAR cache. No API credentials, no server.
import {requestXpSource} from "./xpSourceAcquisition.js";
import {airportDetailsAsync} from "./airportClient.js";
import {readInfrastructure,downloadInfrastructure} from "./infrastructureClient.js";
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
export function flightEnvironment(wall=Date.now(),profile=null){return {speedBasedDefault:true,requireMappedArrival:true,persistAssignments:true,followingTraffic:true,taxiDynamicsVersion:1,dynamicTaxiRouting:true,runwayOccupancy:true,runwayHolding:true,junctionReservations:true,corridorReservations:true,rotationStandFeasibility:true,stableRunwayFlow:true,runways:{...runways},winds:{...winds},stands:Object.fromEntries(Object.entries(stands).map(([id,list])=>[id,applyStandCodeOverrides(list,profile,Number(id))])),ground:{...ground},wall};}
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
export async function ensureLocalFlightEnvironment(profile,onChange=()=>{}){
 try{await local.ensure(dispatchAirports(profile));}finally{onChange(revision);}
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

export async function loadDeliveryInfrastructure(airport){
 const cached=await readInfrastructure(airport);
 if(!cached.data)throw Error("Download homebase infrastructure before selecting a delivery stand.");
 const list=standCatalog(cached.data,airport.icao||airport.ident);ground[airport.id]=cached.data;stands[airport.id]=list;standChecked.set(airport.id,Date.now());revision++;dataRevision++;
 return cached.data;
}

// Route planning must verify new airports before spending money. Reuse an
// existing local package; never refresh an active checkpoint's geometry.
export async function prepareRouteAirport(airport,onProgress=()=>{}){
 try{
  // Existing operational packages remain usable while source diagnostics run separately.
  onProgress("Checking existing airport package "+(airport.icao||airport.ident)+"…");
  try{await local.one(airport,true);if(ground[airport.id])return inspectActivationPack(airport,ground[airport.id],runways[airport.id]);}catch{}
  const xp=await requestXpSource(airport,onProgress);
  if(xp.status==="staged"){
   const v=xp.validation,summary=v?.summary;
   throw Error((airport.icao||airport.ident)+": "+(summary?summary.gatesWithPass+"/"+summary.gates+" gates with verified local pushback. ":v?.status==="error"?"Airport audit failed: "+v.reason+". ":"X-Plane source downloaded. ")+"Live airport admission is still pending. Existing airline operations remain unchanged.");
  }
  onProgress("X-Plane source not published · checking existing legacy airport package…");
  return await prepareAirportForRoute(airport,{
  hydrate:async()=>{await local.one(airport);if(!ground[airport.id])await local.one(airport,true);},
  ground:()=>ground[airport.id],runways:()=>runways[airport.id],
  download:async()=>{await downloadInfrastructure(airport,onProgress);await local.one(airport,true);},
  inspect:inspectActivationPack,onProgress
 });}finally{onProgress("");}
}
