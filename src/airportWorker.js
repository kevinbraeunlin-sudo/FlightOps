// Keep large data out of the executable worker bundle; fetch Vite-hashed JSON assets.
import catalogURL from "./generated/airports.json?url";
import detailsURL from "./generated/airport-details.json?url";
import {createAirportCatalogService} from "./airportCatalogService.js";
let phase="worker bootstrap",loading=null;
const report=p=>{phase=p;self.postMessage({phase:p});};
async function readJSON(url){
 const response=await fetch(url);
 if(!response.ok)throw Error("HTTP "+response.status+" for "+url);
 return response.json();
}
async function load(){
 report("loading airport catalogue");const catalog=await readJSON(catalogURL);
 if(catalog?.schema!==1||!Array.isArray(catalog.airports))throw Error("Unsupported airport database");
 report("loading airport details");const details=await readJSON(detailsURL);
 if(details?.schema!==1||!details.runways||!details.zones||!Number.isFinite(details.count))throw Error("Unsupported airport details");
 report("loading catalogue service");return createAirportCatalogService(catalog,details,undefined,report);
}
self.onmessage=async({data:m})=>{try{if(!loading)loading=load();const handle=await loading;const value=handle(m);self.postMessage({id:m.id,ok:true,value});}catch(e){self.postMessage({id:m.id,ok:false,error:phase+": "+String(e)});}};
