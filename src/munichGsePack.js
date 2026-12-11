import {normalizeGseInfrastructure} from "./gseInfrastructure.js";
export const MUNICH_GSE_URL="https://raw.githubusercontent.com/kevinbraeunlin-sudo/FlightOps/airport-data/gse/EDDM.json";
export const MUNICH_GSE_MAX=12*1024*1024;
export function normalizeMunichGsePack(raw){
 if(raw?.schema!==1||raw.code!=="EDDM"||raw.license!=="ODbL-1.0"||!Array.isArray(raw.gseElements)||!Number.isFinite(Date.parse(raw.generatedAt)))throw Error("Invalid Munich GSE package");
 const gse=normalizeGseInfrastructure(raw.gseElements);
 return {gse,generatedAt:raw.generatedAt,osmTimestamp:raw.osm3s?.timestamp_osm_base??null};
}
export async function fetchMunichGsePack(fetcher=fetch){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),30000);
 try{
  const r=await fetcher(MUNICH_GSE_URL,{signal:ctl.signal,cache:"no-cache"});
  if(r.status===404)throw Error("Munich GSE candidate package has not been published yet.");
  if(!r.ok||Number(r.headers.get("content-length"))>MUNICH_GSE_MAX)throw Error("GSE package unavailable or too large");
  const reader=r.body?.getReader();let text="",bytes=0;
  if(reader){const decoder=new TextDecoder();for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MUNICH_GSE_MAX){await reader.cancel();throw Error("GSE package exceeds size limit");}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
  else{text=await r.text();if(text.length>MUNICH_GSE_MAX)throw Error("GSE package exceeds size limit");}
  return normalizeMunichGsePack(JSON.parse(text));
 }finally{clearTimeout(timer);}
}
