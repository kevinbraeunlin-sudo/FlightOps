// Read-only candidate artifacts. Run after npm run data:airports.
import fs from "node:fs";
import {createHash} from "node:crypto";
import {unpackAirport} from "../src/airportData.js";
import {parseAirport,previewMMMX,previewXpAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {stageXpPoeDeparture,xpDepartureRunways} from "../src/xplanePoeGround.js";
import {stageXpArrivalStands} from "../src/xplanePoeArrival.js";
import {NATIVE_ACTIVATION_SCOPE,nativeCatalogueAirport,nativeActivationCandidate} from "../src/nativeAirportActivation.js";
const catalogue=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(fs.readFileSync("src/generated/airport-details.json","utf8"));
const paths={MMMX:"public/xplane-preview/MMMX.dat",MMMY:"public/xplane-preview/MMMY/MMMY.dat"};
const dir="xp-activation-candidates";fs.mkdirSync(dir,{recursive:true});
const summary=[];
for(const [icao,scope] of Object.entries(NATIVE_ACTIVATION_SCOPE)){
 const airport=nativeCatalogueAirport(catalogue.airports.map(unpackAirport),icao);
 if(!details.zones[airport.id]||!details.runways[airport.id]?.some(r=>!r.closed))throw Error("Missing canonical runway/timezone catalogue: "+icao);
 const bytes=fs.readFileSync(paths[icao]),sourceSha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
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
 const candidate={...nativeActivationCandidate(airport,sourceSha,pack,procedures),runways:xpDepartureRunways(source),catalogueRunways:details.runways[airport.id],zone:details.zones[airport.id]};
 const payload=JSON.stringify(candidate),packageSha=createHash("sha256").update(payload).digest("hex");
 fs.writeFileSync(dir+"/"+icao+".json",payload);
 summary.push({icao,airportId:airport.id,sourceSha,packageSha,status:candidate.status,combinations:candidate.combinations,blocked:candidate.blocked,operational:false,productionReady:false});
 console.log("NATIVE ACTIVATION CANDIDATE",JSON.stringify(summary.at(-1)));
}
fs.writeFileSync(dir+"/summary.json",JSON.stringify(summary,null,2));
if(summary.some(x=>x.status!=="candidate-ready"))process.exitCode=1;
