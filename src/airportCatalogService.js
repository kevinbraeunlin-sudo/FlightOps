import {makeAirportIndex,airportSearch} from "./airportData.js";
import {createMarkerIndex,visibleAirports} from "./airportMarkers.js";
import {admittedAirportIndex,airportAdmission} from "./airportAdmission.js";
import {detailsFor} from "./airportDetails.js";
// Discovery and operational approval are separate. A catalogue pin is never
// permission to create a route or start a flight.
export function createAirportCatalogService(catalog,details,admission=airportAdmission){
 let index=null,operational=null,markers=null;
 return m=>{
  if(m.type==="init"){
   if(!index){index=makeAirportIndex(catalog);operational=admittedAirportIndex(index,admission);markers=createMarkerIndex(index);}
   return {count:index.entries.length,generatedAt:index.generatedAt,runwayCount:details.count,admittedCount:operational.entries.length,initial:airportSearch(operational),browseInitial:airportSearch(index)};
  }
  if(!index)throw Error("Airport catalog not initialized");
  if(m.type==="search")return airportSearch(m.filters?.diagnostic===true||m.filters?.browse===true?index:operational,m.query,m.filters,m.limit);
  if(m.type==="markers")return visibleAirports(markers,m.view);
  if(m.type==="detailsByIcaos"){
   if(!Array.isArray(m.codes)||m.codes.length>100)throw Error("Invalid ICAO detail batch");
   const wanted=new Set(m.codes.map(c=>String(c).toUpperCase())),out={};
   for(const e of index.entries){const code=e.a.icao||e.a.ident;if(wanted.has(code)&&!out[code])out[code]=detailsFor(index,details,e.a.id);}
   return out;
  }
  if(m.type==="details")return detailsFor(index,details,m.airportId);
  throw Error("Unknown airport request");
 };
}
