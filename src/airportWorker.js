// Install message handler before loading the large catalogue modules.
let phase="worker bootstrap",loading=null;
const report=p=>{phase=p;self.postMessage({phase:p});};
async function load(){
 report("loading airport catalogue");const {default:catalog}=await import("./generated/airports.json");
 report("loading airport details");const {default:details}=await import("./generated/airport-details.json");
 report("loading catalogue service");const {createAirportCatalogService}=await import("./airportCatalogService.js");
 return createAirportCatalogService(catalog,details,undefined,report);
}
self.onmessage=async({data:m})=>{try{if(!loading)loading=load();const handle=await loading;const value=handle(m);self.postMessage({id:m.id,ok:true,value});}catch(e){self.postMessage({id:m.id,ok:false,error:phase+": "+String(e)});}};
