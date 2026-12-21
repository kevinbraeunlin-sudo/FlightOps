import details from "./generated/airport-details.json";
import catalog from "./generated/airports.json";
import {createAirportCatalogService} from "./airportCatalogService.js";
const handle=createAirportCatalogService(catalog,details);
self.onmessage=({data:m})=>{try{self.postMessage({id:m.id,ok:true,value:handle(m)});}catch(e){self.postMessage({id:m.id,ok:false,error:String(e)});}};
