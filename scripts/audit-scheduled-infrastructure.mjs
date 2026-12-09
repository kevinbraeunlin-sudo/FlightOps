// Audit published scheduled-service packs using the actual game normalizer.
// Connectivity is a baseline diagnostic, not full aircraft/clearance acceptance.
import {readFileSync,readdirSync,writeFileSync,renameSync} from "node:fs";
import {join} from "node:path";
import {buildAirportData,unpackAirport} from "../src/airportData.js";
import {inspectInfrastructure} from "./infrastructure-quality.mjs";
const [csv,root]=process.argv.slice(2);
const airports=buildAirportData(readFileSync(csv,"utf8"),new Date().toISOString()).airports.map(unpackAirport);
const ids=new Map(airports.map(a=>[a.id,a])),codes=new Map();
for(const a of airports)for(const code of new Set([a.icao,a.ident,a.gps].filter(Boolean))){const list=codes.get(code)||[];list.push(a);codes.set(code,list);}
const rows=[];
for(const file of readdirSync(join(root,"packs")).filter(f=>f.endsWith(".json")).sort()){
 const key=file.slice(0,-5),matches=codes.get(key)||[],a=key.startsWith("OA-")?ids.get(Number(key.slice(3))):matches.length===1?matches[0]:null;
 if(!a?.scheduled)continue;
 const raw=JSON.parse(readFileSync(join(root,"packs",file),"utf8"));
 const row=inspectInfrastructure(raw,a,key);row.generatedAt=raw.generatedAt??null;

 rows.push(row);
}
const best=new Map();
for(const row of rows){const old=best.get(row.airportId);if(!old||row.status==="basic-connected"&&old.status!=="basic-connected"||row.connectedStands>old.connectedStands)best.set(row.airportId,row);}
const unique=[...best.values()],summary={schema:1,scope:"scheduled",updatedAt:new Date().toISOString(),publishedScheduled:unique.length,basicConnected:unique.filter(r=>r.status==="basic-connected").length,incomplete:unique.filter(r=>r.status==="incomplete").length,invalid:unique.filter(r=>r.status==="invalid").length,byReason:Object.fromEntries([...new Set(unique.filter(r=>r.reason).map(r=>r.reason))].map(k=>[k,unique.filter(r=>r.reason===k).length])),airports:unique};
const tmp=join(root,"quality.json.tmp");writeFileSync(tmp,JSON.stringify(summary));renameSync(tmp,join(root,"quality.json"));console.log(JSON.stringify({...summary,airports:undefined}));
