import {INFRA_ENDPOINTS,MAX_RESPONSE,infrastructureQuery,normalizeInfrastructure} from "./airportInfrastructure.js";
export const PROVIDER_NAMES=["Private.coffee","overpass-api.de"];
export function retryDelay(value,now=Date.now()){if(value==null||value==="")return 0;const seconds=Number(value);const ms=Number.isFinite(seconds)?seconds*1000:Date.parse(value)-now;return Number.isFinite(ms)?Math.max(1000,Math.ceil(ms)):0;}
export function overpassDecision(status,retryAfter){
 const wait=retryDelay(retryAfter);
 if(status===429||status===406)return {fallback:false,cooldownMs:Math.max(wait,120000),message:status===429?"Request limit reached. Please try again later.":"Request rejected by provider. Please try again later."};
 if(wait>0)return {fallback:false,cooldownMs:wait,message:"Provider requested a pause (HTTP "+status+")."};
 return {fallback:[502,503,504].includes(status),cooldownMs:30000,message:"Overpass HTTP "+status};
}
async function readBounded(response){
 const length=Number(response.headers.get("content-length"));if(length>MAX_RESPONSE)throw Error("Airport response too large");
 const reader=response.body?.getReader();let text="";
 if(reader){const decoder=new TextDecoder();let bytes=0;for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_RESPONSE){await reader.cancel();throw Error("Airport response too large");}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
 else{text=await response.text();if(text.length>MAX_RESPONSE)throw Error("Airport response too large");}
 return text;
}
function failure(message,cooldownMs=30000){return Object.assign(Error(message),{cooldownMs});}
export async function fetchInfrastructure(a,{fetcher=fetch,progress=()=>{},delay=ms=>new Promise(r=>setTimeout(r,ms)),timeoutMs=90000}={}){
 const q=infrastructureQuery(a),errors=[];
 for(let i=0;i<INFRA_ENDPOINTS.length;i++){
  const name=PROVIDER_NAMES[i];progress(i===0?"Requesting airport data via "+name+"…":"Primary provider unavailable. Trying "+name+"…");
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  let retry=false;
  try{
   let response;try{response=await fetcher(INFRA_ENDPOINTS[i],{method:"POST",body:new URLSearchParams({data:q}),signal:controller.signal});}
   catch(e){if(controller.signal.aborted)throw failure(name+": request timed out after "+Math.round(timeoutMs/1000)+" seconds. Please retry later.",120000);if(e instanceof TypeError){errors.push(name+": network unavailable");retry=true;}else throw e;}
   if(response){
    if(!response.ok){const d=overpassDecision(response.status,response.headers.get("retry-after"));errors.push(name+": "+d.message);if(!d.fallback)throw failure(errors.join(" · "),d.cooldownMs);retry=true;}
    else{progress("Receiving and processing airport geometry…");const raw=JSON.parse(await readBounded(response));if(raw.remark&&/timed?\s*out|timeout/i.test(raw.remark))throw failure(name+": server query timed out. Please retry later.",120000);const result=normalizeInfrastructure(raw,a,Date.now());return {...result,provider:name};}
   }
  }finally{clearTimeout(timer);}
  if(!retry||i===INFRA_ENDPOINTS.length-1)break;
  await delay(3500);
 }
 throw failure(errors.join(" · ")+" — providers unavailable. Please try again later.");
}
