// Explicit gate-specific X-Plane diagnostic; never substitutes a gate or
// asserts that the player's existing legacy package is the same source.
import fs from "node:fs";
import assert from "node:assert/strict";
import {parseAirport,previewMMMX} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {xpBaselineDepartureTrials} from "../src/xplaneBaselineMovement.js";
import {stageXpPoeDeparture} from "../src/xplanePoeGround.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
import {getAircraft} from "../src/aircraft.js";
import {aircraftCode} from "../src/standCodes.js";
const id=process.argv[2]??"787-9",model=getAircraft(id);assert.ok(model);
const raw=fs.readFileSync("public/xplane-preview/MMMX.dat","utf8").split(/\r?\n/),first=raw.findIndex(x=>/^1\s/.test(x)),last=raw.findIndex(x=>/^99\s*$/.test(x)),format=Number(raw.find(x=>/^(1130|1200)\s/.test(x))?.trim().split(/\s+/)[0]);
assert.ok(first>=0&&last>first);
const source=parseAirport(raw.slice(first,last),format),airport={id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport",elevationFt:source.elevationFt};
const pack=stageXpInfrastructure(source,airport,1),preview=previewMMMX(source,42),trials=xpBaselineDepartureTrials(pack,source,preview,id);
const rows=[];
for(const [i,s] of source.stands.entries()){
 if(!/^T2 Gate (?:6[5-9]|70|5[27]A?)$/i.test(s.name))continue;
 const standId="xp-stand/"+i,compat=xpDiagnosticStandCompatibility(pack,source,model,i);
 const attempts=compat.eligible?["05R","23L","05L","23R"].map(runwayEnd=>stageXpPoeDeparture(pack,source,preview,{modelId:id,standId,runwayEnd,towerTrial:true,departureTrials:trials})):[];
 rows.push({standId,label:s.name,sourceCode:s.sourceMaxCode??s.maxCode,effectiveCode:s.maxCode,capacityCorrectionId:s.capacityCorrectionId??null,compat,attempts});
}
const gate=rows.find(x=>x.label==="T2 Gate 67");assert.ok(gate,"Exact Gate 67 not found");
const out={source:"X-Plane bundled MMMX.dat",modelId:id,aircraftCode:aircraftCode(model.wingspanM),rows,productionReady:false};
fs.writeFileSync("mmmx-gate67-"+id+".json",JSON.stringify(out,null,2));
console.log(JSON.stringify({...out,rows:rows.map(r=>({...r,attempts:r.attempts.map(a=>({runwayEnd:a.runwayEnd,status:a.status,failures:a.failures?.map(f=>f.reason)}))}))}));
assert.equal(gate.sourceCode,"C");assert.equal(gate.effectiveCode,"E");assert.equal(gate.capacityCorrectionId,"MMMX-gate67-capacity-v1");assert.equal(gate.compat.eligible,true);assert.equal(gate.attempts.length,4);
console.log("Gate 67 route evidence",JSON.stringify({modelId:id,ready:gate.attempts.filter(x=>x.status==="ready").map(x=>x.runwayEnd),blocked:gate.attempts.filter(x=>x.status!=="ready").map(x=>({runwayEnd:x.runwayEnd,failures:x.failures})),operational:false}));
