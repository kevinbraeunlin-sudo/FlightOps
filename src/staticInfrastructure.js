import {normalizePackStandCapacities} from "./standCodes.js";
import {infrastructureBounds,MAX_RESPONSE,normalizeInfrastructure} from "./airportInfrastructure.js";
// Actual availability is read from the independently published index, never inferred from ICAO.
export const DATA_ROOT="https://raw.githubusercontent.com/kevinbraeunlin-sudo/FlightOps/airport-data/";
export const PLANNED_AIRPORT_CODES=Object.freeze(["EDDM","EDDF","KJFK","MMMX","EBBR"]);
export function staticAirportCode(a){return [a?.icao,a?.ident,a?.gps].find(code=>typeof code==="string"&&/^[A-Z][A-Z0-9]{3}$/.test(code))||null;}
export function airportPackKeys(a){const code=staticAirportCode(a);return [Number.isSafeInteger(a?.id)&&a.id>0?"OA-"+a.id:null,code].filter(Boolean);}
export function validPackKey(key){return typeof key==="string"&&(/^[A-Z][A-Z0-9]{3}$/.test(key)||/^OA-[1-9][0-9]{0,14}$/.test(key));}
export function normalizeStaticPack(raw,a,now){
 const code=staticAirportCode(a);
 if(!airportPackKeys(a).includes(raw?.code)||raw?.schema!==1||raw.license!=="ODbL-1.0"||!Array.isArray(raw.bounds)||raw.bounds.length!==4||!raw.bounds.every(Number.isFinite))throw Error("Invalid airport data pack");
 const [s,w,n,e]=raw.bounds;
 if(!infrastructureBounds(a).every(b=>b[0]>=s&&b[1]>=w&&b[2]<=n&&b[3]<=e))throw Error("Static airport pack does not cover requested bounds");
 const result=normalizeInfrastructure(raw,a,now);
 if(raw.code.startsWith("OA-")){if(raw.airportId!==a.id||raw.coverage!=="regional-bbox")throw Error("Invalid regional airport identity");}else if(!result.counts.runway||!result.counts.taxiway||!result.graph.edges.length)throw Error("Static airport pack lacks runway or taxiway geometry");
 const standCapacities=normalizePackStandCapacities(raw.standCapacities,result.features);
 return {...result,icao:code,...(standCapacities.length?{standCapacities}:{}),provider:"Geofabrik / FlightOps data pack",source:raw.source,coverage:raw.coverage||"static-bbox"};
}
export function normalizePackIndex(raw){
 if(raw?.schema!==1||!Array.isArray(raw.airports))throw Error("Invalid infrastructure index");
 const codes=new Set();
 for(const x of raw.airports){if(!validPackKey(x?.code)||!Number.isSafeInteger(x.bytes)||x.bytes<=0||x.bytes>MAX_RESPONSE)throw Error("Invalid airport index entry");codes.add(x.code);}
 return codes;
}
export function packAvailability(a,codes){
 const code=staticAirportCode(a);
 if(code==="EDDM")return "available"; // Retained same-origin bootstrap pack.
 if(airportPackKeys(a).some(key=>codes?.has(key)))return "available";
 if(!codes)return "unknown";
 return code&&PLANNED_AIRPORT_CODES.includes(code)?"pending":"unavailable";
}
let indexCache=null,indexPromise=null,indexTime=0,requestSerial=0;
function freshURL(url){return url+"?flightops_refresh="+Date.now()+"-"+(++requestSerial);}
function packageURL(key){return DATA_ROOT+"packs/"+key+".json";}
async function boundedJSON(url,fetcher,timeoutMs=30000,fresh=false){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetcher(fresh?freshURL(url):url,{signal:controller.signal,cache:fresh?"no-store":"no-cache"});
  if(!response.ok)throw Object.assign(Error("HTTP "+response.status),{status:response.status});
  if(Number(response.headers.get("content-length"))>MAX_RESPONSE)throw Error("Static data pack too large");
  const reader=response.body?.getReader();
  if(!reader){const text=await response.text();if(text.length>MAX_RESPONSE)throw Error("Static data pack too large");return JSON.parse(text);}
  const decoder=new TextDecoder();let text="",bytes=0;
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_RESPONSE){await reader.cancel();throw Error("Static data pack too large");}text+=decoder.decode(value,{stream:true});}
  return JSON.parse(text+decoder.decode());
 }finally{clearTimeout(timer);}
}
export async function publishedPackCodes({fetcher=fetch,force=false}={}){
 if(!force&&indexCache&&Date.now()-indexTime<60000)return indexCache;
 if(indexPromise){if(!force)return indexPromise;await indexPromise;return publishedPackCodes({fetcher,force:true});}
 indexPromise=(async()=>{try{const raw=await boundedJSON(DATA_ROOT+"index.json",fetcher,12000,true);indexCache=normalizePackIndex(raw);indexTime=Date.now();return indexCache;}catch(e){return force?null:indexCache;}finally{indexPromise=null;}})();
 return indexPromise;
}
// A newly published file can be present before the CDN serves the new index.
 // Probe only this airport's known keys; never infer publication from an ICAO alone.
async function directPack(a,fetcher,timeoutMs=12000){
 let failed=null;
 for(const key of airportPackKeys(a)){
  try{const raw=await boundedJSON(packageURL(key),fetcher,timeoutMs,true);return normalizeStaticPack(raw,a,Date.now());}
  catch(e){if(e.status!==404)failed=e;}
 }
 if(failed)throw failed;
 return null;
}
export async function airportPackAvailability(a,{fetcher=fetch,force=false}={}){
 if(staticAirportCode(a)==="EDDM")return "available";
 const codes=await publishedPackCodes({fetcher,force}),state=packAvailability(a,codes);
 if(state==="available")return state;
 if(!force)return state;
 try{return await directPack(a,fetcher)?"available":codes?state:"unknown";}catch{return "unknown";}
}
function unavailable(message){return Object.assign(Error(message),{unavailable:true});}
export async function fetchStaticPack(a,baseURL,{fetcher=fetch,progress=()=>{}}={}){
 const code=staticAirportCode(a);
 if(!airportPackKeys(a).length)throw unavailable("No airport package identifier available.");
 progress("Checking published airport data…");
 if(code==="EDDM"||code==="MMMX"){
  // Preserve the working Munich package even before the separate data branch exists.
  try{const raw=await boundedJSON(new URL("infrastructure/"+code+".json",baseURL).href,fetcher);return normalizeStaticPack(raw,a,Date.now());}
  catch(e){if(code==="EDDM"&&e.status!==404)throw e;}
 }
 const codes=await publishedPackCodes({fetcher});
 const state=packAvailability(a,codes),key=airportPackKeys(a).find(k=>codes?.has(k));
 if(key){
  progress("Downloading prepared "+key+" airport data…");
  try{const raw=await boundedJSON(packageURL(key),fetcher,30000,true);progress("Processing prepared airport geometry…");return normalizeStaticPack(raw,a,Date.now());}
  catch(e){if(e.status!==404)throw e;}
 }
 progress("Checking airport package directly…");
 const result=await directPack(a,fetcher,12000);
 if(result)return result;
 if(state==="unknown"||state==="available")throw Error("Airport package could not be confirmed. Try again online.");
 throw unavailable(state==="pending"?"Airport package is planned but has not been published yet.":"No prepared infrastructure package for this airport yet.");
}

export async function publishedCoverage({fetcher=fetch}={}){return boundedJSON(DATA_ROOT+"coverage.json",fetcher,12000);}
