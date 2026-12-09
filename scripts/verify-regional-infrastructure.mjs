import {readFileSync,readdirSync,statSync,renameSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {buildAirportData,unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {MAX_RESPONSE} from "../src/airportInfrastructure.js";
const [csv,staging,target]=process.argv.slice(2);
const airports=new Map(buildAirportData(readFileSync(csv,"utf8"),new Date().toISOString()).airports.map(r=>[r[0],unpackAirport(r)]));
mkdirSync(target,{recursive:true});
let verified=0,failed=0,empty=0;
const budget=600*1024**2;let bytes=readdirSync(target).filter(f=>f.endsWith(".json")).reduce((n,f)=>n+statSync(join(target,f)).size,0);
for(const file of readdirSync(staging).filter(f=>/^OA-[1-9][0-9]*\.json$/.test(f))){
 try{const id=Number(file.slice(3,-5)),a=airports.get(id),path=join(staging,file);if(!a||!a.scheduled||statSync(path).size>MAX_RESPONSE)throw Error("Invalid size/ID or non-scheduled airport");const raw=JSON.parse(readFileSync(path,"utf8")),d=normalizeStaticPack(raw,a,Date.now());
 if(d.features.length!==raw.elements.length)throw Error("Rejected geometry in source");
 if(!d.features.length)empty++;
 // Write only after successful validation; staging and destination are on the same runner disk.
 const dest=join(target,file),size=statSync(path).size;let old=0;try{old=statSync(dest).size;}catch(e){if(e.code!=="ENOENT")throw e;}
 if(bytes-old+size>budget){console.warn("Publication budget reached; deferring",file);continue;}
 renameSync(path,dest);bytes+=size-old;verified++;
 }catch(e){console.error(file,String(e));failed++;}
}
console.log("Regional packages verified:",verified,"empty mapped coverage:",empty,"rejected:",failed);
if(failed)process.exitCode=1;
