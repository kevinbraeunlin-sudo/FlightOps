import {createMainMapMunichDay,advanceMainMapMunichDay,mainMapMunichSnapshot} from "./mainMapMunichDay.js";
import {fetchStaticPack} from "./staticInfrastructure.js";
let runtime=null;
self.onmessage=async({data:m})=>{try{
 if(m.type==="init"){
  const ground=m.cached||await fetchStaticPack(m.airport,m.baseURL);
  runtime=createMainMapMunichDay(m.airport,m.runways,ground,m.catalog,m.count);
 }else if(m.type==="step"&&runtime)advanceMainMapMunichDay(runtime,m.target);
 else throw Error("Munich day not initialized");
 self.postMessage({ok:true,...mainMapMunichSnapshot(runtime)});
}catch(e){runtime=null;self.postMessage({ok:false,error:String(e?.message||e)});}};
