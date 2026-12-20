// Parent process always imports unchanged production profiles. Run one
// candidate in a fresh child process, preserving actual legacy model identity,
// price, livery, cabin and purchase records. No file edits or runtime flag in game.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {getAircraft} from "../src/aircraft.js";
import {legacyPhaseSamples} from "./boeing-checkpoint-compatibility.mjs";
import {planAtLevel,performanceProfile,performancePosition} from "../src/flightPerformance.js";
import {reviewBoeingCandidate,boeingCalibrationFields} from "../src/boeingCandidateProfiles.js";
import {boeingProfileReleased} from "../src/boeingRelease.js";
import {defaultCabin} from "../src/cabin.js";
import {defaultOptions,orderQuote} from "../src/aircraftOrder.js";
import {purchaseAircraftCart,cartAction,validateFleet,purchaseLiveries} from "../src/fleet.js";
const id=process.argv[2];
if(!process.argv.includes("--boeing-baseline")){
 const baseline=spawnSync(process.execPath,["--import","./scripts/boeing-candidate-loader.mjs","scripts/run-boeing-candidate.mjs",id,"--boeing-baseline"],{stdio:"inherit",env:{...process.env}});
 if(baseline.error)throw baseline.error;
 process.exit(baseline.status??1);
}
const model=getAircraft(id),p=reviewBoeingCandidate(model);
assert.ok(model?.marketEligible&&p&&!p.cabinMigrationRequired,"Candidate unavailable or existing cabin would exceed payload");
assert.equal(model.structuralMzfwKg,null,"Expected unchanged legacy profile");
assert.equal(model.boeingCandidateTrial,undefined);
const cabin=defaultCabin(model),options=defaultOptions(id),quote=orderQuote(model,cabin,options);
const now=Date.UTC(2026,11,7),homebase={id:42,icao:"MMMX",ident:"MMMX",iata:"MEX",name:"Mexico City",lat:19.436,lng:-99.072,zone:"UTC",type:"large_airport"};
const airlineIcao="TST",liveryId=purchaseLiveries(model,airlineIcao).find(x=>x.name==="Generic")?.id??null;
const initial={airlineIcao,homebase,fleet:[],airlineCabins:[],startingCapital:quote.total+1000000,balance:quote.total+1000000,operatingNetUsd:0,createdAt:now,airportPreferences:[],groundProfiles:[],blockHistory:[]};
const saved=purchaseAircraftCart(initial,cartAction([{modelId:id,registrations:["XA-OLD"],deliveryStandIds:["isolated-legacy-stand"],liveryId,cabin,options,maxTaxiSpeedKt:22}]),now);
assert.deepEqual(validateFleet(JSON.parse(JSON.stringify(saved.fleet)),airlineIcao),saved.fleet);
const overlay={...boeingCalibrationFields(model),proposedGamePriceUsd:model.gamePriceUsd,boeingCandidateTrial:true};
const motionOrigin={lat:50.033,lng:8.57,elevationFt:364},motionDestination={lat:48.11,lng:16.57,elevationFt:600};
const sampleMotion=version=>{const oldPlan=planAtLevel(motionOrigin,motionDestination,id,null,20000,version);assert.ok(oldPlan,"Legacy motion fixture required");
const oldFlight={origin:motionOrigin,destination:motionDestination,departure:now,arrival:now+oldPlan.durationMs,runwayPlan:null,motionProfile:{version,modelId:id,cruiseFt:20000}};
return {flight:oldFlight,profile:performanceProfile(id,version),positions:[60000,120000,240000].map(t=>performancePosition(oldFlight,now+t))};};
const oldMotion=sampleMotion(5),preReleaseMotion=sampleMotion(6);
const baseline={oldMotion,preReleaseMotion,oldPhaseSamples:legacyPhaseSamples(id),preReleasePhaseSamples:legacyPhaseSamples(id,6),id,airlineIcao,fleet:saved.fleet,startingCapital:saved.startingCapital,balance:saved.balance,liveries:model.liveries,price:model.gamePriceUsd,maxPassengers:model.maxPassengers,lengthM:model.lengthM,wingspanM:model.wingspanM};
const active=boeingProfileReleased(id),args=active?["scripts/verify-airbus-native.mjs",id,"--boeing-active"]:["--import","./scripts/boeing-candidate-loader.mjs","scripts/verify-airbus-native.mjs",id,"--boeing-candidate"];
const child=spawnSync(process.execPath,args,{stdio:"inherit",env:{...process.env,FLIGHTOPS_CANDIDATE_OVERLAY:JSON.stringify({id,overlay}),FLIGHTOPS_CANDIDATE_BASELINE:JSON.stringify(baseline)}});
if(child.error)throw child.error;
process.exitCode=child.status??1;
