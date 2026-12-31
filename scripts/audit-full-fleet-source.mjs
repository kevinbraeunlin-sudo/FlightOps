// Every catalogue model against verified actual scenery. Compatibility is
// independent of native path/lifecycle evidence and does not grant admission.
import fs from "node:fs";
import assert from "node:assert/strict";
import {AIRCRAFT} from "../src/aircraft.js";
import {unpackAirport} from "../src/airportData.js";
import {nativeCatalogueAirport} from "../src/nativeAirportActivation.js";
import {normalizeXpSourceIndex,verifyXpSourceBytes} from "../src/xpSourceAcquisition.js";
import {parseAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
import {xpStagedAircraftReadiness} from "../src/xpStagedAircraft.js";
const root="public/xplane-preview",index=normalizeXpSourceIndex(JSON.parse(fs.readFileSync(root+"/index.json","utf8")));
const catalogue=JSON.parse(fs.readFileSync("src/generated/airports.json","utf8")).airports.map(unpackAirport);
const codes=process.argv.slice(2);if(!codes.length)codes.push("MMMX","MMMY","EIDW");
const report={schema:1,revision:process.env.GITHUB_SHA??null,scope:"actual X-Plane stand size/type classification only; no path or operational acceptance",productionReady:false,airports:[]};
for(const icao of codes){
 const a=nativeCatalogueAirport(catalogue,icao),entry=index.get(icao);assert.ok(entry,"Source not in index: "+icao);
 const sourceBytes=await verifyXpSourceBytes(fs.readFileSync(root+"/"+entry.path),entry,a);
 const lines=sourceBytes.raw.split(/\r?\n/),first=lines.findIndex(l=>/^1\s/.test(l)),last=lines.findIndex(l=>/^99\s*$/.test(l));
 const source=parseAirport(lines.slice(first,last),sourceBytes.format),pack=stageXpInfrastructure(source,a,1);
 const models=AIRCRAFT.map(m=>{
  const matching=source.stands.map((s,i)=>({standId:"xp-stand/"+i,label:s.name,kind:s.kind,sourceCode:s.maxCode,...xpDiagnosticStandCompatibility(pack,source,m,i)}));
  const reasons={};for(const stand of matching.filter(s=>!s.eligible))reasons[stand.reason]=(reasons[stand.reason]??0)+1;
  return {modelId:m.id,marketEligible:m.marketEligible,...xpStagedAircraftReadiness(m.id),eligibleGates:matching.filter(s=>s.eligible&&s.kind==="gate").length,eligibleOtherStands:matching.filter(s=>s.eligible&&s.kind!=="gate").length,excludedReasons:reasons,stands:matching};
 });
 assert.equal(models.length,AIRCRAFT.length);
 report.airports.push({icao,airportId:a.id,sourceSha:sourceBytes.gitBlobSha,standCount:source.stands.length,models});
 console.log(JSON.stringify({icao,airportId:a.id,stands:source.stands.length,models:models.length,eligibleGates:models.filter(m=>m.eligibleGates>0).length,noEligibleGates:models.filter(m=>!m.eligibleGates).map(m=>m.modelId)}));
}
fs.writeFileSync("full-fleet-source-audit.json",JSON.stringify(report));
