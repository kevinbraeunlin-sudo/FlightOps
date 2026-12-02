import {infrastructureBounds,MAX_RESPONSE,normalizeInfrastructure} from "./airportInfrastructure.js";
export const STATIC_AIRPORT_CODES=Object.freeze(["EDDM"]);
export function staticAirportCode(a){return [a.icao,a.ident,a.gps].find(code=>STATIC_AIRPORT_CODES.includes(code))||null;}
export function normalizeStaticPack(raw,a,now){
 const code=staticAirportCode(a);
 if(!code||raw?.schema!==1||raw.code!==code||raw.license!=="ODbL-1.0"||!Array.isArray(raw.bounds)||raw.bounds.length!==4||!raw.bounds.every(Number.isFinite))throw Error("Invalid airport data pack");
 const [s,w,n,e]=raw.bounds;
 if(!infrastructureBounds(a).every(b=>b[0]>=s&&b[1]>=w&&b[2]<=n&&b[3]<=e))throw Error("Static airport pack does not cover requested bounds");
 const result=normalizeInfrastructure(raw,a,now);
 if(!result.counts.runway||!result.counts.taxiway||!result.graph.edges.length)throw Error("Static airport pack lacks runway or taxiway geometry");
 return {...result,provider:"Geofabrik / FlightOps data pack",source:raw.source,coverage:"static-bbox"};
}
export async function fetchStaticPack(a,baseURL,{fetcher=fetch,progress=()=>{}}={}){
 const code=staticAirportCode(a);if(!code)return null;
 progress("Downloading prepared "+code+" airport data…");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 try{
  const response=await fetcher(new URL("infrastructure/"+code+".json",baseURL).href,{signal:controller.signal,cache:"no-cache"});
  if(!response.ok)throw Error("Static "+code+" data pack is not available (HTTP "+response.status+"). The airport package was not published. Check the deployment.");
  if(Number(response.headers.get("content-length"))>MAX_RESPONSE)throw Error("Static data pack too large");
  const text=await response.text();if(text.length>MAX_RESPONSE)throw Error("Static data pack too large");
  progress("Processing prepared airport geometry…");return normalizeStaticPack(JSON.parse(text),a,Date.now());
 }finally{clearTimeout(timer);}
}
