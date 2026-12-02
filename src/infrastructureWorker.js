import {INFRA_ENDPOINT,MAX_RESPONSE,infrastructureQuery,normalizeInfrastructure} from "./airportInfrastructure.js";
self.onmessage=async({data:a})=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
 try{const response=await fetch(INFRA_ENDPOINT,{method:"POST",body:new URLSearchParams({data:infrastructureQuery(a)}),signal:controller.signal});
 if(!response.ok)throw Error("Overpass HTTP "+response.status+" — try again later");
 const length=Number(response.headers.get("content-length"));if(length>MAX_RESPONSE)throw Error("Airport response too large");
 const reader=response.body?.getReader();let text="";
 if(reader){const decoder=new TextDecoder();let bytes=0;for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_RESPONSE){await reader.cancel();throw Error("Airport response too large");}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}else{text=await response.text();if(text.length>MAX_RESPONSE)throw Error("Airport response too large");}
 const result=normalizeInfrastructure(JSON.parse(text),a,Date.now());self.postMessage({ok:true,result});
 }catch(e){self.postMessage({ok:false,error:String(e)});}finally{clearTimeout(timer);}
};
