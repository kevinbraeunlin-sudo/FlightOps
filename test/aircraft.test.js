import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT,AIRBUS_NEW_IDS,NEW_NATIVE_IDS,AIRBUS_PENDING_IDS,getAircraft,searchAircraft,matchingLiveries,liveryStatus} from "../src/aircraft.js";
test("108 unique visible reference models with distinct IDs even if ICAO repeats",()=>{assert.equal(AIRCRAFT.length,108);assert.equal(new Set(AIRCRAFT.map(a=>a.id)).size,108);assert.equal(getAircraft("777f").icao,getAircraft("777-200lr").icao);assert.equal(getAircraft("777f").role,"cargo");});
test("search by model, ICAO, manufacturer and livery",()=>{assert.equal(searchAircraft({query:"B789"})[0].id,"787-9");assert.ok(searchAircraft({query:"Airbus A350"}).length===3);assert.ok(searchAircraft({query:"AeroMexico"}).some(a=>a.id==="737-800"));});
test("airline compatibility is only confirmed by explicit livery, not real-world fleet",()=>{assert.equal(liveryStatus(getAircraft("a350-900"),"AMX"),"unverified");assert.equal(matchingLiveries(getAircraft("a350-900"),"DLH").length,2);assert.ok(searchAircraft({airline:"AMX",confirmedOnly:true}).every(a=>matchingLiveries(a,"AMX").length>0));assert.equal(matchingLiveries(getAircraft("crj-900"),"DLH").length,0);});
test("market prices are simulation values; military and GA excluded; unknowns remain null",()=>{assert.ok(searchAircraft({marketOnly:true}).every(a=>a.gamePriceUsd>0&&a.marketEligible));assert.equal(getAircraft("a320neo").rangeNm,3402);assert.equal(getAircraft("a350-900").rangeNm,8099);assert.equal(getAircraft("a350-900").ifAircraftId,null);assert.equal(getAircraft("a350-900").simbriefVerified,false);});

import {purchaseLiveries,preferredPurchaseLivery,migrateLiveryId} from "../src/fleet.js";
test("A320neo uses actual IF Lufthansa liveries and permits City as a clearly named group option",()=>{
 const m=getAircraft("a320neo"),types=matchingLiveries(m,"DLH");
 assert.ok(!m.liveries.some(l=>l.id==="a320neo-screen-lufthansa"));
 assert.ok(types.some(l=>l.id==="a320neo-screen-lufthansa-lovehansa"));
 const city=matchingLiveries(m,"LHX").find(l=>l.id==="a320neo-screen-lufthansa-city");
 assert.equal(city.image,"images/A20N/lufthansa-city.png");
 assert.ok(purchaseLiveries(m,"DLH").includes(city));
 assert.equal(preferredPurchaseLivery(m,"DLH"),city);
 assert.equal(migrateLiveryId(m.id,"DLH","a320neo-screen-lufthansa"),city.id);
 assert.equal(migrateLiveryId(m.id,"DLH","a320neo-screen-lufthansa-lovehansa"),"a320neo-screen-lufthansa-lovehansa");
});

test("owner released new standalone models with distinct identities and no substitute artwork",()=>{assert.equal(AIRBUS_PENDING_IDS.length,0);assert.equal(AIRBUS_NEW_IDS.length,16);assert.equal(NEW_NATIVE_IDS.length,33);for(const id of NEW_NATIVE_IDS){const a=getAircraft(id);assert.ok(a.flightOpsNative&&a.provisionalMarketRelease&&a.marketEligible);assert.equal(a.gamePriceUsd,a.proposedGamePriceUsd);assert.equal(a.ifAircraftId,null);assert.equal(a.liveries.length,0);assert.ok(searchAircraft({marketOnly:true}).some(m=>m.id===id));assert.ok(["48h-fixture-passed","48h-taxi-in-unresolved","48h-fixture-failed","untested"].includes(a.acceptanceStatus));}assert.equal(getAircraft("a321lr").icao,getAircraft("a321xlr").icao);assert.notEqual(getAircraft("a321lr").id,getAircraft("a321xlr").id);});

import {groundSpeedProfile} from "../src/groundSpeedProfiles.js";
import {taxiDynamics} from "../src/taxiDynamics.js";
import {performanceProfile} from "../src/flightPerformance.js";
import {towerTakeoffProfile,wakeCategory} from "../src/progressiveTower.js";
import {defaultCabin} from "../src/cabin.js";
import {orderQuote} from "../src/aircraftOrder.js";
import {weightBalance} from "../src/weightBalance.js";
test("33 provisional native profiles have consistent inputs and purchase quotes",()=>{for(const id of NEW_NATIVE_IDS){const a=getAircraft(id);assert.equal(a.profileStatus,"provisional-game-calibration");assert.ok(a.emptyWeightKg<a.structuralMzfwKg&&a.structuralMzfwKg<=a.mlwKg&&a.mlwKg<=a.mtowKg&&a.mtowKg<=a.maxRampWeightKg,id);assert.ok(a.emptyWeightKg+a.maxPassengers*a.passengerWeightKg+a.cargoKg<=a.structuralMzfwKg,id);assert.ok(a.fuelKg>0&&a.rangeNm>0&&a.cruiseMach>0&&a.ceilingFt>0&&a.proposedGamePriceUsd>0,id);assert.ok(groundSpeedProfile(id)&&taxiDynamics(id,1).straightKt>0,id);assert.equal(performanceProfile(id).rotationKt,a.rotationKt);assert.equal(towerTakeoffProfile(id).targetKt,a.rotationKt);assert.equal(towerTakeoffProfile(id).climbFpm,a.climbFpm);const cabin=defaultCabin(a);assert.equal(orderQuote(a,cabin).total,a.proposedGamePriceUsd);assert.ok(weightBalance(a,{passengers:a.maxPassengers}).withinKnownLimits,id);assert.equal(wakeCategory(id),a.role==="wide"||id.startsWith("707-320")?"heavy":"medium");}const u=getAircraft("a350-900ulr");assert.equal(u.icao,"A359");assert.equal(u.weightVariant,"WV013 ULR");assert.equal(u.fuelKg,129500);assert.equal(u.rangeNm,9700);assert.equal(u.mlwKg,205000);assert.equal(u.structuralMzfwKg,192000);assert.equal(u.maxPassengers,173);assert.equal(getAircraft("a350-900").rangeNm,8099);});

test("v202 X-Plane gate acceptance evidence updates only confirmed native profiles",()=>{for(const id of ["717-200","737-900er","a321xlr","e190-e2","707-320b"])assert.equal(getAircraft(id).acceptanceStatus,"48h-fixture-passed");for(const id of ["727-100","727-200","727-200-advanced","737-max-8-200"])assert.equal(getAircraft(id).acceptanceStatus,"48h-fixture-failed");assert.equal(getAircraft("e195-e2").acceptanceStatus,"untested");});
