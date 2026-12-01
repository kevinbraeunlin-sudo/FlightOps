import {mkdir,writeFile,rename} from "node:fs/promises";
import {buildAirportData,AIRPORT_SOURCE} from "../src/airportData.js";
let csv;
for(let attempt=1;attempt<=3;attempt++){try{const response=await fetch(AIRPORT_SOURCE,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error("HTTP "+response.status);csv=await response.text();break;}catch(e){if(attempt===3)throw e;console.warn("Airport download retry",attempt,String(e));await new Promise(r=>setTimeout(r,1500*attempt));}}
const data=buildAirportData(csv,new Date().toISOString());
if(data.airports.length<10000)throw Error("Airport catalog unexpectedly incomplete: "+data.airports.length);
for(const code of ["EDDF","EDDM","MMMX","OMDB","KJFK","RJTT","YSSY","FAOR","SBGR"]){if(!data.airports.some(a=>a[1]===code||a[2]===code||a[4]===code))throw Error("Required reference airport missing: "+code);}
await mkdir("src/generated",{recursive:true});await writeFile("src/generated/airports.json.tmp",JSON.stringify(data));await rename("src/generated/airports.json.tmp","src/generated/airports.json");
console.log("Prepared "+data.airports.length+" active land airports from OurAirports.");
