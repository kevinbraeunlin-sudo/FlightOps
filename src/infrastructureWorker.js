import {fetchInfrastructure} from "./overpassRequest.js";
import {fetchStaticPack} from "./staticInfrastructure.js";
self.onmessage=async({data:a})=>{try{const progress=message=>self.postMessage({progress:message});const result=await fetchStaticPack(a,a.baseURL,{progress})||await fetchInfrastructure(a,{progress});self.postMessage({ok:true,result});}catch(e){self.postMessage({ok:false,error:e instanceof Error?e.message:String(e),cooldownMs:e?.cooldownMs||30000});}};
