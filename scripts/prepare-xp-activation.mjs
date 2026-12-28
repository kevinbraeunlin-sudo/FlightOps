// Read-only candidate artifacts. Run after npm run data:airports.
import fs from "node:fs";
import {createHash} from "node:crypto";
import {unpackAirport} from "../src/airportData.js";
import {parseAirport,previewMMMX,previewXpAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "../src/xplanePoeGround.js";
import {stageXpArrivalStands} from "../src/xplanePoeArrival.js";
import {NATIVE_ACTIVATION_SCOPE,NATIVE_MUNICH_VERIFICATION_SCOPE,NATIVE_MUNICH_VERIFICATION_SOURCES,nativeCatalogueAirport,nativeActivationCandidate} from "../src/nativeAirportActivation.js";
import {normalizeXpSourceIndex,verifyXpSourceBytes} from "../src/xpSourceAcquisition.js";
const munich=process.argv.includes("--munich");
const scopes=munich?NATIVE_MUNICH_VERIFICATION_SCOPE:NATIVE_ACTIVATION_SCOPE;
async function bounded(url,max){
 const res=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!res.ok)throw Error("Native source HTTP "+res.status);
 const reader=res.body.getReader(),chunks=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw Error("Native source too large");}chunks.push(value);}
 return Buffer.concat(chunks,total);
}
const catalogue=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(fs.readFileSync("src/generated/airport-details.json","utf8"));
const paths={MMMX:"public/xplane-preview/MMMX.dat",MMMY:"public/xplane-preview/MMMY/MMMY.dat"};
const dir=munich?"xp-munich-verification":"xp-activation-candidates";fs.mkdirSync(dir,{recursive:true});
const summary=[];
for(const [icao,scope] of Object.entries(scopes)){
 const airport=nativeCatalogueAirport(catalogue.airports.map(unpackAirport),icao);
 if(!details.zones[airport.id]||!details.runways[airport.id]?.some(r=>!r.closed))throw Error("Missing canonical runway/timezone catalogue: "+icao);
 let bytes;
 if(icao==="EDDM"){
  const base="https://kevinbraeunlin-sudo.github.io/FlightOps/xplane-preview/";
  const index=JSON.parse((await bounded(base+"index.json",2*1024*1024)).toString("utf8"));
  if(index.sourceSha256!=="82df60d737257f183b9a3c53aaaaf24ec5658a5f82656de7986ae9304afb6cce")throw Error("Munich source catalogue changed");
  const entry=normalizeXpSourceIndex(index).get(icao);
  if(!entry)throw Error("Munich source not published");
  bytes=await bounded(base+entry.path,12*1024*1024);
  await verifyXpSourceBytes(bytes,entry,airport);
  if(createHash("sha256").update(bytes).digest("hex")!=="b3d881ef294eec754b05a678574180665fa8349ae0f8c4b18877eff454bcc2c8")throw Error("Munich raw source changed");
 }else bytes=fs.readFileSync(paths[icao]);
 const sourceSha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 if(munich&&(sourceSha!==NATIVE_MUNICH_VERIFICATION_SOURCES[icao].sourceSha||airport.id!==NATIVE_MUNICH_VERIFICATION_SOURCES[icao].airportId))throw Error("Canonical Munich verification source changed");
 const raw=bytes.toString("utf8"),lines=raw.split(/\r?\n/),first=lines.findIndex(s=>/^1\s/.test(s)),last=lines.findIndex(s=>/^99\s*$/.test(s)),format=Number(lines.find(s=>/^(1130|1200)\s/.test(s))?.trim().split(/\s+/)[0]);
 if(first<0||last<=first||![1130,1200].includes(format))throw Error("Invalid native source: "+icao);
 const source=parseAirport(lines.slice(first,last),format),pack=stageXpInfrastructure(source,airport,1),preview=icao==="MMMX"?previewMMMX(source,airport.id):previewXpAirport(source,airport.id,airport);
 const procedures=[];
 for(const p of scope){
  try{
   const departure=stageXpPoeDeparture(pack,source,preview,{modelId:p.modelId,standId:p.standId,runwayEnd:p.departure,towerTrial:true});
   const arrival=stageXpArrivalStands(pack,source,preview,p.modelId,{standIds:[p.standId]});
   procedures.push({modelId:p.modelId,standId:p.standId,departure,arrival});
  }catch(e){procedures.push({modelId:p.modelId,standId:p.standId,reason:String(e?.message||e)});}
 }
 const candidate={...nativeActivationCandidate(airport,sourceSha,pack,procedures,scope),runways:xpDepartureRunways(source),catalogueRunways:details.runways[airport.id],zone:details.zones[airport.id]};
 const payload=JSON.stringify(candidate),packageSha=createHash("sha256").update(payload).digest("hex");
 fs.writeFileSync(dir+"/"+icao+".json",payload);
 summary.push({icao,airportId:airport.id,sourceSha,packageSha,status:candidate.status,combinations:candidate.combinations,blocked:candidate.blocked,operational:false,productionReady:false});
 console.log("NATIVE ACTIVATION CANDIDATE",JSON.stringify(summary.at(-1)));
}
fs.writeFileSync(dir+"/summary.json",JSON.stringify(summary,null,2));
if(summary.some(x=>x.status!=="candidate-ready"))process.exitCode=1;
