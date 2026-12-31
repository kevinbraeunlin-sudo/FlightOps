import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {CODE_LIMITS,aircraftCode,standCodeAccepts} from "../src/standCodes.js";
import {getAircraft} from "../src/aircraft.js";
import {standCapacitySuitable} from "../src/gatePlanning.js";
import {normalizeXpSourceIndex,verifyXpSourceBytes} from "../src/xpSourceAcquisition.js";
import {parseAirport,previewXpAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
import {xpDiagnosticStandCompatibility} from "../src/xplaneFleetContourAudit.js";
import {xpStagingRouteSupported,stageXpPoeDeparture} from "../src/xplanePoeGround.js";
import {stageXpArrivalStands} from "../src/xplanePoeArrival.js";

test("stand A–F is a maximum size, never an exact-size requirement",()=>{
 const codes=Object.keys(CODE_LIMITS);
 for(const [i,stand] of codes.entries())for(const [j,aircraft] of codes.entries())
  assert.equal(standCodeAccepts(stand,aircraft),j<=i,aircraft+" at "+stand);
 for(const invalid of [null,undefined,"","G","a"])assert.equal(standCodeAccepts("F",invalid),false);
 assert.equal(standCodeAccepts("G","C"),false);
});

test("real Monterrey source allows smaller jets at larger stands without waiving aircraft type",async()=>{
 const airport={id:4732,icao:"MMMY",lat:25.778,lng:-100.107,type:"large_airport"};
 const root="public/xplane-preview",index=normalizeXpSourceIndex(JSON.parse(fs.readFileSync(root+"/index.json")));
 const e=index.get(airport.icao),v=await verifyXpSourceBytes(fs.readFileSync(root+"/"+e.path),e,airport);
 const lines=v.raw.split(/\r?\n/),source=parseAirport(lines.slice(lines.findIndex(s=>/^1\s/.test(s)),lines.findIndex(s=>/^99\s*$/.test(s))),v.format);
 const pack=stageXpInfrastructure(source,airport,1),preview=previewXpAirport(source,airport.id,airport),stand=source.stands[43],effective=pack.standCapacities.find(x=>x.featureId==="xp-stand/43");
 assert.equal(stand.name,"05");assert.equal(effective.code,"D");assert.ok(stand.aircraftTypes.includes("jets"));
 for(const id of ["crj-200","a320-200"]){
  const m=getAircraft(id);assert.ok(["B","C"].includes(aircraftCode(m.wingspanM)));
  assert.equal(standCapacitySuitable({standCode:effective.code,maxWingspanM:effective.maxWingspanM??null},m),true);
  assert.equal(xpDiagnosticStandCompatibility(pack,source,m,43).eligible,true);
  const arrival=stageXpArrivalStands(pack,source,preview,id,{standIds:["xp-stand/43"]});
  assert.equal(arrival.status,"ready");assert.equal(arrival.stands[0].id,"xp-stand/43");
  assert.equal(arrival.productionReady,false);
  for(const runwayEnd of ["11","29"]){
   const departure=stageXpPoeDeparture(pack,source,preview,{modelId:id,standId:"xp-stand/43",runwayEnd});
   assert.equal(departure.status,"ready",id+" at "+runwayEnd);
   assert.equal(departure.productionReady,false);
  }
 }
 assert.equal(xpDiagnosticStandCompatibility(pack,source,getAircraft("a380-800"),43).reason,"stand-size");
 // Same size is not the same aircraft category: EMB-120 is a turboprop,
 // not a regional jet; real Stand F21 is explicitly B/turboprops.
 const emb=getAircraft("emb-120"),dash=getAircraft("dash-8-q400");
 assert.equal(source.stands[0].name,"F21");
 assert.equal(xpDiagnosticStandCompatibility(pack,source,emb,0).eligible,true);
 assert.equal(xpDiagnosticStandCompatibility(pack,source,emb,43).reason,"source-aircraft-type");
 assert.equal(xpDiagnosticStandCompatibility(pack,source,dash,0).reason,"stand-size");
});

test("alternative mapped diagnostic pairs remain isolated and require arrival taxi scope",()=>{
 for(const dest of ["EGPH","EDDM"]){
  assert.equal(xpStagingRouteSupported("EIDW",dest,true),true);
  assert.equal(xpStagingRouteSupported(dest,"EIDW",true),true);
  assert.equal(xpStagingRouteSupported("EIDW",dest,false),false);
 }
 assert.equal(xpStagingRouteSupported("EGPH","MMMX",true),false);
});
