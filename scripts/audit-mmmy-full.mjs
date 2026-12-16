import fs from "node:fs";
import assert from "node:assert/strict";
import {parseAirport,previewXpAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {auditXpAirportInventory} from "../src/xplaneTaxiNetworkAudit.js";
import {xpBaselineDepartureTrials} from "../src/xplaneBaselineMovement.js";
import {stageXpPoeDeparture} from "../src/xplanePoeGround.js";
import {stageXpArrivalAccess} from "../src/xplanePoeArrival.js";
import {getAircraft,AIRCRAFT} from "../src/aircraft.js";
import {aircraftCode} from "../src/standCodes.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
const raw=fs.readFileSync("public/xplane-preview/MMMY/MMMY.dat","utf8").split(/\r?\n/),source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
const airport={id:43,icao:"MMMY",lat:25.778,lng:-100.107,type:"large_airport",elevationFt:source.elevationFt};
const pack=stageXpInfrastructure(source,airport,1),preview=previewXpAirport(source,airport.id,airport),before=JSON.stringify(pack);
const inventory=auditXpAirportInventory(pack,AIRCRAFT.filter(m=>aircraftCode(m.wingspanM)).map(m=>m.id));
const ends=source.runways.flatMap(r=>r.ends.map(e=>e.ident)),models=[];
for(const modelId of ["a320-200","777-300er"]){
 const model=getAircraft(modelId),departureTrials=xpBaselineDepartureTrials(pack,source,preview,modelId),arrival=stageXpArrivalAccess(pack,source,preview,{modelId}),stands=[];
 for(const [i,s] of source.stands.entries()){
  const standId="xp-stand/"+i,compat=xpDiagnosticStandCompatibility(pack,source,model,i),a=arrival.candidates.find(c=>c.standId===standId);
  let departures=[];
  if(s.kind==="gate"&&compat.eligible&&departureTrials.some(t=>t.standId===standId)){
   departures=ends.map(runwayEnd=>{const d=stageXpPoeDeparture(pack,source,preview,{standId,modelId,runwayEnd,towerTrial:true,departureTrials});return {runwayEnd,status:d.status,takeoff:d.takeoff,failures:d.failures};});
  }
  stands.push({standId,label:s.name,kind:s.kind,code:s.maxCode,compatible:compat.eligible,compatibilityReason:compat.reason,arrival:a?{runwayEnds:[...new Set(a.connections.map(c=>c.runwayEnd))]}:null,arrivalReason:arrival.excluded.find(x=>x.standId===standId)?.reason??(s.kind!=="gate"?"Remote/other stand not yet exercised":null),departures,departureReason:departures.length?null:compat.eligible?"No verified gate pushback/taxi-out candidate":compat.reason,bidirectionalPreflight:!!a&&departures.some(d=>d.status==="ready"),operational:false});
 }
 models.push({modelId,stands,counts:{total:stands.length,compatible:stands.filter(s=>s.compatible).length,arrival:stands.filter(s=>s.arrival).length,departure:stands.filter(s=>s.departures.some(d=>d.status==="ready")).length,bidirectional:stands.filter(s=>s.bidirectionalPreflight).length}});
}
assert.equal(JSON.stringify(pack),before);
const report={airport:"MMMY",sourceFormat:source.format,runways:source.runways,inventory,models,productionReady:false,notes:["All source stands inventoried; directed topology per compatible catalog model.","Native arrival and departure preflight for A320-200 and 777-300ER; remote/non-gate local movement not yet exercised.","Bidirectional preflight is not actual flight acceptance."]};
fs.writeFileSync("mmmy-full-airport-audit.json",JSON.stringify(report,null,2));
console.log("MMMY full audit",JSON.stringify({stands:inventory.total,byKind:inventory.byKind,byCode:inventory.bySourceCode,runways:ends,models:models.map(m=>({modelId:m.modelId,counts:m.counts,bidirectional:m.stands.filter(s=>s.bidirectionalPreflight).map(s=>s.label),gate207:m.stands.find(s=>s.standId==="xp-stand/69")})),productionReady:false}));
