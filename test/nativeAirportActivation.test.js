import test from "node:test";
import assert from "node:assert/strict";
import {nativeCatalogueAirport,nativeActivationCandidate,matchNativeActivation,NATIVE_ACTIVATION_SCOPE} from "../src/nativeAirportActivation.js";
import {createAirportAdmission} from "../src/airportAdmission.js";
const airport={id:12345,icao:"MMMX",lat:19,lng:-99,elevationFt:7316,scheduled:true};
const s={id:"xp-stand/57",label:"T2 Gate 67",position:{lat:19,lng:-99},heading:90,nodeId:2,xpArrivalOnly:true,accessPath:[{lat:19,lng:-99},{lat:19,lng:-99.001}]};
const pack={source:"x-plane-apt.dat",eligibleForProduction:false,airportId:airport.id,code:airport.icao,lat:airport.lat,lng:airport.lng,fetchedAt:1,features:[{id:s.id,ref:s.label,kind:"parking_position"}],graph:{nodes:{1:{},2:{}}}};
const scope=[NATIVE_ACTIVATION_SCOPE.MMMX[0]],common={status:"ready",airportId:airport.id,fetchedAt:1,modelId:"777-300er",operational:false,productionReady:false};
const row={modelId:common.modelId,standId:s.id,departure:{...common,code:"MMMX",towerTrial:true,stand:s,runwayEnd:"05R",reverse:s.accessPath,taxi:{runwayEnd:"05R",points:[s.accessPath[1],s.accessPath[0]]}},arrival:{...common,icao:"MMMX",stands:[s],connections:[{standId:s.id,connections:[{runwayEnd:"23L",nodes:[1,2]}]}]}};
const sourceSha="a".repeat(40),packageSha="b".repeat(64),candidate=(rows=[row])=>nativeActivationCandidate(airport,sourceSha,pack,rows,scope);
test("exact canonical identity, no duplicate or non-scheduled catalogue substitution",()=>{
 assert.equal(nativeCatalogueAirport([airport],"MMMX"),airport);
 assert.throws(()=>nativeCatalogueAirport([airport,airport],"MMMX"));
 assert.throws(()=>nativeCatalogueAirport([{...airport,scheduled:false}],"MMMX"));
 assert.throws(()=>nativeActivationCandidate(airport,sourceSha,{...pack,airportId:42},[row],scope));
});
test("native candidate requires independent matching arrival and departure at same stand",()=>{
 const c=candidate();assert.equal(c.status,"candidate-ready");assert.equal(c.combinations.length,2);assert.equal(c.productionReady,false);
 for(const rows of [[],[row,row],[{...row,arrival:{...row.arrival,connections:[]}}],[{...row,departure:{...row.departure,runwayEnd:"23L"}}],[{...row,arrival:{...row.arrival,fetchedAt:2}}],[{...row,departure:{...row.departure,stand:{...s,heading:180}}}]]){
  const rejected=candidate(rows);assert.equal(rejected.status,"incomplete");assert.equal(rejected.combinations.length,0);
 }
});
test("candidate never activates without exact separately accepted registry entry and matching bytes",()=>{
 const c=candidate(),registry={schema:1,revision:"fixture",airports:[{status:"admitted",airportId:airport.id,icao:airport.icao,sourceSha,packageSha,evidence:"fixture",ownerAccepted:true,combinations:c.combinations}]};
 const admission=createAirportAdmission(registry);
 assert.equal(matchNativeActivation(c,packageSha,airport,createAirportAdmission({...registry,airports:[]})),null);
 assert.equal(matchNativeActivation(c,"c".repeat(64),airport,admission),null);
 assert.equal(matchNativeActivation({...c,sourceSha:"d".repeat(40)},packageSha,airport,admission),null);
 assert.equal(matchNativeActivation(candidate([]),packageSha,airport,admission),null);
 assert.equal(matchNativeActivation(c,packageSha,airport,admission).movementAuthority,false);
 const wrong=createAirportAdmission({...registry,airports:[{...registry.airports[0],combinations:[{...c.combinations[0],standId:"xp-stand/99"}]}]});
 assert.equal(matchNativeActivation(c,packageSha,airport,wrong),null);
});
