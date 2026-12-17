import fs from "node:fs";
import path from "node:path";
import {unpackAirport} from "../src/airportData.js";
import {normalizeXpSourceIndex} from "../src/xpSourceAcquisition.js";
import {FIRST_AIRPORT_BATCH,planXpAuditBatch} from "../src/xpAuditBatchPlan.js";
const root="public/xplane-preview",out="xp-audit-input",raw=JSON.parse(fs.readFileSync(root+"/index.json","utf8")),index=normalizeXpSourceIndex(raw);
const airports=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")).airports.map(unpackAirport);
const mode=process.env.AUDIT_MODE||"first",explicit=(process.env.AUDIT_CODES||"").trim();
if(!["first","explicit","catalogue"].includes(mode))throw Error("Unknown batch mode");
const codes=mode==="first"?FIRST_AIRPORT_BATCH:mode==="explicit"?explicit.toUpperCase().split(/[ ,]+/).filter(Boolean):null;
const plan=planXpAuditBatch(airports,index,{codes,offset:Number(process.env.AUDIT_OFFSET||0),limit:Number(process.env.AUDIT_LIMIT||7)});
fs.mkdirSync(out,{recursive:true});
for(const e of plan.entries){if(!e.source)continue;const target=path.join(out,e.source.path);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,e.source.path),target);}
const batch={...plan,sourceArchiveSha:raw.sourceSha256??null,commit:process.env.GITHUB_SHA??null};
fs.writeFileSync(out+"/plan.json",JSON.stringify(batch,null,2));
const matrix=plan.entries.map(e=>e.icao);
if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,"matrix="+JSON.stringify(matrix)+"\n"+"has_airports="+String(matrix.length>0)+"\n");
console.log(JSON.stringify({totalLargeMedium:plan.totalLargeMedium,nextOffset:plan.nextOffset,entries:plan.entries.map(e=>({icao:e.icao,type:e.airport?.type,status:e.status,reason:e.reason}))},null,2));
