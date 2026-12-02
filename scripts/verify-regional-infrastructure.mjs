import {readFileSync,readdirSync,statSync,renameSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {buildAirportData,unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {MAX_RESPONSE} from "../src/airportInfrastructure.js";
const [csv,staging,target]=process.argv.slice(2);
const airports=new Map(buildAirportData(readFileSync(csv,"utf8"),new Date().toISOString()).airports.map(r=>[r[0],unpackAirport(r)]));
mkdirSync(target,{recursive:true});
let verified=0,failed=0,empty=0;
for(const file of readdirSync(staging).filter(f=>/^OA-[1-9][0-9]*\.json$/.test(f))){
 try{const id=Number(file.slice(3,-5)),a=airports.get(id),path=join(staging,file);if(!a||statSync(path).size>MAX_RESPONSE)throw Error("Invalid size/ID");const raw=JSON.parse(readFileSync(path,"utf8")),d=normalizeStaticPack(raw,a,Date.now());
 if(d.features.length!==raw.elements.length)throw Error("Rejected geometry in source");
 if(!d.features.length)empty++;
 // Write only after successful validation; staging and destination are on the same runner disk.
 const dest=join(target,file);renameSync(path,dest);verified++;
 }catch(e){console.error(file,String(e));failed++;}
}
console.log("Regional packages verified:",verified,"empty mapped coverage:",empty,"rejected:",failed);
if(failed)process.exitCode=1;
