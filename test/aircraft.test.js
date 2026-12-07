import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT,getAircraft,searchAircraft,matchingLiveries,liveryStatus} from "../src/aircraft.js";
test("51 unique visible reference models with distinct IDs even if ICAO repeats",()=>{assert.equal(AIRCRAFT.length,51);assert.equal(new Set(AIRCRAFT.map(a=>a.id)).size,51);assert.equal(getAircraft("777f").icao,getAircraft("777-200lr").icao);assert.equal(getAircraft("777f").role,"cargo");});
test("search by model, ICAO, manufacturer and livery",()=>{assert.equal(searchAircraft({query:"B789"})[0].id,"787-9");assert.ok(searchAircraft({query:"Airbus A350"}).length===2);assert.ok(searchAircraft({query:"AeroMexico"}).some(a=>a.id==="737-800"));});
test("airline compatibility is only confirmed by explicit livery, not real-world fleet",()=>{assert.equal(liveryStatus(getAircraft("a350-900"),"AMX"),"unverified");assert.equal(matchingLiveries(getAircraft("a350-900"),"DLH").length,2);assert.ok(searchAircraft({airline:"AMX",confirmedOnly:true}).every(a=>matchingLiveries(a,"AMX").length>0));assert.equal(matchingLiveries(getAircraft("crj-900"),"DLH").length,0);});
test("market prices are simulation values; military and GA excluded; unknowns remain null",()=>{assert.ok(searchAircraft({marketOnly:true}).every(a=>a.gamePriceUsd>0&&a.marketEligible));assert.equal(getAircraft("a320neo").rangeNm,3402);assert.equal(getAircraft("a350-900").rangeNm,8099);assert.equal(getAircraft("a350-900").ifAircraftId,null);assert.equal(getAircraft("a350-900").simbriefVerified,false);});

test("A320neo standard Lufthansa is available before special Lovehansa; existing special ID unchanged",()=>{
 const types=matchingLiveries(getAircraft("a320neo"),"DLH");
 assert.equal(types[0].name,"Lufthansa");
 assert.equal(types[0].id,"a320neo-screen-lufthansa");
 assert.ok(types.some(l=>l.id==="a320neo-screen-lufthansa-lovehansa"));
});
