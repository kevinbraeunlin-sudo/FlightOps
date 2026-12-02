import {fetchInfrastructure} from "./overpassRequest.js";
self.onmessage=async({data:a})=>{try{const result=await fetchInfrastructure(a,{progress:message=>self.postMessage({progress:message})});self.postMessage({ok:true,result});}catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:String(e),cooldownMs:e?.cooldownMs||30000});}};
