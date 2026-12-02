import catalog from "./generated/airports.json";
import {makeAirportIndex,airportSearch} from "./airportData.js";
let index=null;
self.onmessage=({data:m})=>{try{
 if(m.type==="init"){if(!index)index=makeAirportIndex(catalog);self.postMessage({id:m.id,ok:true,value:{count:index.entries.length,generatedAt:index.generatedAt,initial:airportSearch(index)}});}
 else if(m.type==="search"){if(!index)throw Error("Airport catalog not initialized");self.postMessage({id:m.id,ok:true,value:airportSearch(index,m.query,m.filters,m.limit)});}
 else throw Error("Unknown airport request");
 }catch(e){self.postMessage({id:m.id,ok:false,error:String(e)});}
};
