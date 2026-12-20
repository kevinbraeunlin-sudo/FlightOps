import details from "./generated/airport-details.json";
import {detailsFor} from "./airportDetails.js";
import catalog from "./generated/airports.json";
import {makeAirportIndex,airportSearch} from "./airportData.js";
import {createMarkerIndex,visibleAirports,markerAirportsWithNetwork} from "./airportMarkers.js";
import {admittedAirportIndex} from "./airportAdmission.js";
let index=null,operational=null,markers=null;
self.onmessage=({data:m})=>{try{
 if(m.type==="init"){if(!index){index=makeAirportIndex(catalog);operational=admittedAirportIndex(index);markers=createMarkerIndex(operational);}self.postMessage({id:m.id,ok:true,value:{count:index.entries.length,generatedAt:index.generatedAt,runwayCount:details.count,admittedCount:operational.entries.length,initial:airportSearch(operational)}});}
 else if(m.type==="search"){if(!index)throw Error("Airport catalog not initialized");self.postMessage({id:m.id,ok:true,value:airportSearch(m.filters?.diagnostic===true?index:operational,m.query,m.filters,m.limit)});}
 else if(m.type==="markers"){if(!markers)throw Error("Airport catalog not initialized");self.postMessage({id:m.id,ok:true,value:visibleAirports(markerAirportsWithNetwork(markers,index,Array.isArray(m.view?.networkIds)?m.view.networkIds:[]),m.view)});}
 else if(m.type==="detailsByIcaos"){if(!index||!Array.isArray(m.codes)||m.codes.length>100)throw Error("Invalid ICAO detail batch");const wanted=new Set(m.codes.map(c=>String(c).toUpperCase())),out={};for(const e of index.entries){const code=e.a.icao||e.a.ident;if(wanted.has(code)&&!out[code])out[code]=detailsFor(index,details,e.a.id);}self.postMessage({id:m.id,ok:true,value:out});}
 else if(m.type==="details"){if(!index)throw Error("Airport catalog not initialized");self.postMessage({id:m.id,ok:true,value:detailsFor(index,details,m.airportId)});}
 else throw Error("Unknown airport request");
 }catch(e){self.postMessage({id:m.id,ok:false,error:String(e)});}
};
