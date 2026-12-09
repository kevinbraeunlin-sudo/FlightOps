import {readFileSync,readdirSync,statSync,renameSync,mkdirSync,existsSync} from "node:fs";
import {join} from "node:path";
import {buildAirportData,unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {MAX_RESPONSE} from "../src/airportInfrastructure.js";
import {inspectInfrastructure,improvesInfrastructure} from "./infrastructure-quality.mjs";
const [csv,staging,target,mode]=process.argv.slice(2);
const airports=new Map(buildAirportData(readFileSync(csv,"utf8"),new Date().toISOString()).airports.map(r=>[r[0],unpackAirport(r)]));
mkdirSync(target,{recursive:true});
let verified=0,failed=0,empty=0;
const budget=600*1024**2;let bytes=readdirSync(target).filter(f=>f.endsWith(".json")).reduce((n,f)=>n+statSync(join(target,f)).size,0);
for(const file of readdirSync(staging).filter(f=>/^OA-[1-9][0-9]*\.json$/.test(f))){
 try{const id=Number(file.slice(3,-5)),a=airports.get(id),path=join(staging,file);if(!a||!a.scheduled||statSync(path).size>MAX_RESPONSE)throw Error("Invalid size/ID or non-scheduled airport");const raw=JSON.parse(readFileSync(path,"utf8")),d=normalizeStaticPack(raw,a,Date.now());
 if(d.features.length!==raw.elements.length)throw Error("Rejected geometry in source");
 if(!d.features.length)empty++;
 // Write only after successful validation; staging and destination are on the same runner disk.
 const dest=join(target,file),size=statSync(path).size;
 if(mode==="--repair"){
  const next=inspectInfrastructure(raw,a);const oldPaths=[dest,...[...new Set([a.icao,a.ident,a.gps].filter(x=>/^[A-Z][A-Z0-9]{3}$/.test(x||"")))].map(code=>join(target,code+".json"))].filter(p=>existsSync(p));
  const old=oldPaths.map(p=>{try{return inspectInfrastructure(JSON.parse(readFileSync(p,"utf8")),a);}catch{return {status:"invalid"};}});
  if(old.some(q=>!improvesInfrastructure(q,next))){console.log("Repair unchanged or regressive; retained previous package",file,next.reason);continue;}
  if(next.status==="invalid"){console.log("Rejected invalid repair",file);continue;}
  console.log("Verified improved infrastructure",file,next.status,next.connectedStands);
 }let old=0;try{old=statSync(dest).size;}catch(e){if(e.code!=="ENOENT")throw e;}
 if(bytes-old+size>budget){console.warn("Publication budget reached; deferring",file);continue;}
 renameSync(path,dest);bytes+=size-old;verified++;
 }catch(e){console.error(file,String(e));failed++;}
}
console.log("Regional packages verified:",verified,"empty mapped coverage:",empty,"rejected:",failed);
if(failed)process.exitCode=1;
