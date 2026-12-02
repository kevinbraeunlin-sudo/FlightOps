import {mkdir,writeFile,rename} from "node:fs/promises";
import {find} from "geo-tz";
import {buildAirportData,AIRPORT_SOURCE} from "../src/airportData.js";
import {buildAirportDetails,RUNWAY_SOURCE} from "../src/airportDetails.js";
async function download(url){for(let attempt=1;attempt<=3;attempt++){try{const response=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error("HTTP "+response.status);return await response.text();}catch(e){if(attempt===3)throw e;console.warn("Data download retry",attempt,String(e));await new Promise(r=>setTimeout(r,1500*attempt));}}}
const [csv,runwayCSV]=await Promise.all([download(AIRPORT_SOURCE),download(RUNWAY_SOURCE)]);
const data=buildAirportData(csv,new Date().toISOString());
if(data.airports.length<10000)throw Error("Airport catalog unexpectedly incomplete: "+data.airports.length);
for(const code of ["EDDF","EDDM","MMMX","OMDB","KJFK","RJTT","YSSY","FAOR","SBGR"]){if(!data.airports.some(a=>a[1]===code||a[2]===code||a[4]===code))throw Error("Required reference airport missing: "+code);}
const details=buildAirportDetails(data,runwayCSV,find);
if(details.count<10000)throw Error("Runway catalog unexpectedly incomplete: "+details.count);
if(details.unknown>data.airports.length*.05)throw Error("Too many unresolved airport time zones: "+details.unknown);
for(const code of ["EDDF","MMMX","OMDB"]){const a=data.airports.find(a=>a[1]===code||a[2]===code||a[4]===code);if(!details.runways[a[0]]?.some(r=>!r.closed)||!details.zones[a[0]])throw Error("Missing reference airport details "+code);}
await mkdir("src/generated",{recursive:true});
for(const [name,value] of [["airports",data],["airport-details",details]]){await writeFile("src/generated/"+name+".json.tmp",JSON.stringify(value));await rename("src/generated/"+name+".json.tmp","src/generated/"+name+".json");}
console.log("Prepared "+data.airports.length+" active land airports, "+details.count+" runway records, "+details.unknown+" unresolved time zones.");
