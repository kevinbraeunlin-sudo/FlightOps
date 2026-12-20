import test from "node:test";
import assert from "node:assert/strict";
import {BOEING_PROFILES,BOEING_LEGACY_IDS,BOEING_LEGACY_PERFORMANCE_PROFILES} from "../src/boeingProfiles.js";
import {BOEING_ACTIVATED_IDS,boeingProfileReleased} from "../src/boeingRelease.js";
import {getAircraft,AIRCRAFT} from "../src/aircraft.js";
import {AIRCRAFT_ICON_PATHS,aircraftIconPath,aircraftIconSize} from "../src/aircraftIcons.js";
import {resolveImportImagePath,imageEntryLimit} from "../src/imageImportPaths.js";
import {IMAGE_PATHS} from "../src/liveryCatalog.js";
import {groundSpeedProfile} from "../src/groundSpeedProfiles.js";
import {taxiDynamics} from "../src/taxiDynamics.js";
import {performanceProfile} from "../src/flightPerformance.js";
import {buildSmoothGroundPlan} from "../src/smoothGroundMotion.js";
import {aircraftCode} from "../src/standCodes.js";
import {defaultCabin,cabinStats} from "../src/cabin.js";
import {weightBalance} from "../src/weightBalance.js";
test("36 commercial Boeing models have geometry, taxi, flight and cabin reference support",()=>{
 assert.equal(Object.keys(BOEING_PROFILES).length,45);
 assert.equal(AIRCRAFT.filter(a=>a.maker==="Boeing"&&a.marketEligible).length,45);
 assert.equal(getAircraft("737-100").icao,"B731");assert.equal(getAircraft("737-200").icao,"B732");assert.equal(getAircraft("767-300f").role,"cargo");
 for(const id of BOEING_LEGACY_IDS){
  const a=getAircraft(id),p=BOEING_PROFILES[id];
  assert.ok(a.marketEligible&&a.lengthM>0&&a.wingspanM>0&&a.rangeNm>0);
  assert.ok(groundSpeedProfile(id)&&taxiDynamics(id,1).deceleration>0&&performanceProfile(id));
  assert.ok(cabinStats(a,defaultCabin(a)).valid);
  const icon=aircraftIconSize(a.icao,.5,90,{ground:true});
  assert.ok(Math.abs(icon.widthPx*.5-a.wingspanM)<1e-8);
  assert.ok(Math.abs(icon.heightPx*.5-a.lengthM)<1e-8);
  assert.ok(AIRCRAFT_ICON_PATHS.has(aircraftIconPath(a.icao)));
  const plan=buildSmoothGroundPlan([{lat:48.6,lng:9.2},{lat:48.6,lng:9.203},{lat:48.603,lng:9.203}],22.5,id,false,"forward",1,1);
  assert.ok(plan.durationMs>0);assert.equal(plan.segments.at(-1).v1,0);
  if(boeingProfileReleased(id)){assert.ok(weightBalance(a,{passengers:a.maxPassengers,cargoKg:a.cargoKg}).withinKnownLimits);assert.ok(a.boeingProfileActive);}else assert.equal(weightBalance(a),null);
 }
 assert.equal(aircraftCode(getAircraft("747-8").wingspanM),"F");assert.equal(aircraftCode(getAircraft("737-800").wingspanM),"C");
});
test("seven supplied 737 root filenames and nested canonical paths are accepted",()=>{
 for(let n=3;n<=9;n++){const name="B73"+n+".png",path="aircraft-icons/"+name;for(const entry of [name,"aircraft-icons/"+name,"package/aircraft-icons/"+name,name.toLowerCase()])assert.equal(resolveImportImagePath(entry,"aircraft"),path);}
 assert.ok(imageEntryLimit("aircraft")>=623939);
 assert.equal(resolveImportImagePath("B733.png","livery"),null);
 assert.equal(resolveImportImagePath("../B733.png","aircraft"),null);
 assert.equal(resolveImportImagePath("B731.png","aircraft"),"aircraft-icons/B731.png");
 assert.equal(resolveImportImagePath("unknown.png","aircraft"),null);
 assert.equal(imageEntryLimit("livery"),500000);
});
test("Boeing livery images resolve, legacy IDs preserved and freighter separated",()=>{
 const a=getAircraft("737-800"),old=a.liveries.find(l=>l.name==="AeroMexico");
 assert.equal(old.id,"737-800-001");assert.equal(old.image,"images/B738/aeromexico.png");
 assert.ok(IMAGE_PATHS.has(old.image));assert.equal(resolveImportImagePath("B738/aeromexico.png"),old.image);
 assert.equal(resolveImportImagePath("images/B748/lufthansa.png"),"images/B748/lufthansa.png");
 assert.equal(resolveImportImagePath("images/B77F/lufthansa-cargo.png"),"images/B77F/lufthansa-cargo.png");
 assert.equal(resolveImportImagePath("images/B77L/lufthansa-cargo.png"),null);
 assert.equal(resolveImportImagePath("images/B733/random.png"),null);
 for(const id of Object.keys(BOEING_PROFILES))for(const l of getAircraft(id).liveries)if(l.image)assert.ok(IMAGE_PATHS.has(l.image),l.image);
});

test("767 variants share the correct icon but never their livery asset folders",()=>{for(const [id,key,icao] of [["767-200","B762","B762"],["767-200er","B762ER","B762"],["767-300","B763","B763"],["767-300er","B763ER","B763"],["767-300f","B763F","B763"],["767-400er","B764","B764"]]){const a=getAircraft(id);assert.equal(a.icao,icao);assert.equal(aircraftIconPath(a.icao),"aircraft-icons/"+icao+".png");assert.equal(a.liveries.find(l=>l.name==="Generic").image,"images/"+key+"/generic.png");assert.equal(resolveImportImagePath("images/"+key+"/generic.png"),"images/"+key+"/generic.png");}});

import {BOEING_SCREENSHOT_LIVERY_NAMES} from "../src/boeingLiveryCatalog.js";
import {liveryAssetKey,slug} from "../src/liveryCatalog.js";
import {purchaseLiveries,preferredPurchaseLivery} from "../src/fleet.js";
test("every supplied preview belongs to the correct model; Generic remains a valid choice",()=>{
 const models=AIRCRAFT.filter(a=>a.maker==="Boeing"&&a.marketEligible);
 for(const [key,names] of Object.entries(BOEING_SCREENSHOT_LIVERY_NAMES)){
  const model=models.find(a=>liveryAssetKey(a.id,a.icao)===key);assert.ok(model,key);
  assert.equal(model.liveries.length,names.split("|").length,key);assert.equal(model.reportedLiveries,names.split("|").length,key);
  assert.equal(new Set(model.liveries.map(l=>l.id)).size,model.liveries.length);
  for(const name of names.split("|"))assert.ok(model.liveries.some(l=>l.image==="images/"+key+"/"+slug(name)+".png"),key+" "+name);
  assert.equal(preferredPurchaseLivery(model,"ZZZ").name,"Generic");
 }
 for(const id of ["737-300","737-400","737-500","737-600"])assert.deepEqual(purchaseLiveries(getAircraft(id),"AMX").map(l=>l.name),["Generic"]);
 for(const id of ["737-700","737-max-8","757-200","777-200er","787-8","787-9"])assert.equal(preferredPurchaseLivery(getAircraft(id),"AMX").name,"AeroMexico");
 assert.equal(preferredPurchaseLivery(getAircraft("737-max-8"),"RYR").name,"Ryanair");
 assert.equal(getAircraft("777-200").liveries.length,1);
});

import {BOEING_NEW_IDS} from "../src/boeingIntegrationProfiles.js";
import {towerTakeoffProfile,wakeCategory} from "../src/progressiveTower.js";
import {xpStagedAircraftSupported} from "../src/xpStagedAircraft.js";
test("nine new standalone Boeing passenger models have native calibration and distinct artwork",()=>{
 assert.equal(BOEING_NEW_IDS.length,9);const paths=new Set();
 for(const id of BOEING_NEW_IDS){const a=getAircraft(id);assert.ok(a.marketEligible&&a.flightOpsNative&&a.provisionalMarketRelease);assert.equal(a.liveries.length,0);assert.equal(a.acceptanceStatus,"48h-fixture-passed");assert.ok(a.structuralMzfwKg>=a.emptyWeightKg+a.maxPassengers*a.passengerWeightKg+a.cargoKg);assert.equal(towerTakeoffProfile(id).targetKt,a.rotationKt);assert.ok(xpStagedAircraftSupported(id));assert.ok(cabinStats(a,defaultCabin(a)).valid);assert.ok(weightBalance(a,{passengers:a.maxPassengers}).withinKnownLimits);const path=aircraftIconPath(a.icao,id);assert.equal(path,"aircraft-icons/"+id+".png");assert.equal(resolveImportImagePath(id.toUpperCase()+".PNG","aircraft"),path);paths.add(path);const sz=aircraftIconSize(a.icao,.125,0,{ground:true,modelId:id});assert.ok(Math.abs(sz.widthPx*.125-a.wingspanM)<1e-8);assert.ok(Math.abs(sz.heightPx*.125-a.lengthM)<1e-8);assert.equal(wakeCategory(id),id.startsWith("707-320")?"heavy":"medium");}
 assert.equal(paths.size,9);assert.equal(aircraftIconPath("B739","737-900"),"aircraft-icons/B739.png");assert.equal(aircraftIconPath("B38M","737-max-8"),"aircraft-icons/B38M.png");assert.equal(resolveImportImagePath("Boeing 737-8-200.png","aircraft"),"aircraft-icons/737-max-8-200.png");assert.equal(resolveImportImagePath("B703.png","aircraft"),null);assert.equal(resolveImportImagePath("B722.png","aircraft"),null);
});

import {BOEING_REFERENCE_PROFILES} from "../src/boeingReferenceProfiles.js";
test("36 legacy Boeing reference rows are separate from active weight and motion limits",()=>{assert.equal(Object.keys(BOEING_REFERENCE_PROFILES).length,36);for(const id of BOEING_LEGACY_IDS){const a=getAircraft(id),r=BOEING_REFERENCE_PROFILES[id];assert.equal(a.manufacturerWeightReference,r);assert.ok(r.structuralMzfwKg<=r.mlwKg&&r.mlwKg<=r.mtowKg);assert.ok(r.maxRampWeightKg==null||r.mtowKg<=r.maxRampWeightKg);assert.ok(r.emptyWeightKg==null||r.emptyWeightKg<r.structuralMzfwKg);assert.ok(r.fuelCapacityL>0&&r.weightSource&&r.sourceTable);assert.equal(a.structuralMzfwKg,boeingProfileReleased(id)?r.structuralMzfwKg:null);if(boeingProfileReleased(id)){assert.ok(weightBalance(a,{passengers:a.maxPassengers,cargoKg:a.cargoKg}).withinKnownLimits);assert.ok(a.boeingProfileActive);}else assert.equal(weightBalance(a),null);}assert.equal(BOEING_REFERENCE_PROFILES["737-max-10"].weightReferenceStatus,"preliminary");assert.equal(BOEING_REFERENCE_PROFILES["747sp"].maxRampWeightKg,null);assert.equal(BOEING_REFERENCE_PROFILES["787-9"].mtowKg,254692);});

import {BOEING_CANDIDATE_PROFILES,reviewBoeingCandidate} from "../src/boeingCandidateProfiles.js";
test("all 36 Boeing candidate profiles are complete but cannot mutate existing operations",()=>{assert.equal(Object.keys(BOEING_CANDIDATE_PROFILES).length,36);for(const id of BOEING_LEGACY_IDS){const a=getAircraft(id),p=reviewBoeingCandidate(a);assert.equal(p.activationBlocked,!boeingProfileReleased(id));assert.equal(p.status,"candidate-not-active");assert.equal(a.candidateProfile,BOEING_CANDIDATE_PROFILES[id]);assert.equal(p.currentSeats,a.maxPassengers);assert.ok(p.emptyWeightKg<p.structuralMzfwKg&&p.structuralMzfwKg<=p.mlwKg&&p.mlwKg<=p.mtowKg&&p.mtowKg<=p.maxRampWeightKg);assert.ok(p.fuelKg>0&&p.cargoBudgetKg>=0&&p.takeoffSeconds>0);assert.equal(p.cabinMigrationRequired,p.seatPayloadKg>p.payloadKg);assert.equal(a.structuralMzfwKg,boeingProfileReleased(id)?p.structuralMzfwKg:null);if(boeingProfileReleased(id)){assert.ok(weightBalance(a,{passengers:a.maxPassengers,cargoKg:a.cargoKg}).withinKnownLimits);assert.ok(a.boeingProfileActive);}else assert.equal(weightBalance(a),null);assert.equal(a.rotationKt,boeingProfileReleased(id)?p.rotationKt:undefined);}assert.equal(BOEING_CANDIDATE_PROFILES["737-max-10"].emptyWeightStatus,"game-estimate");assert.equal(BOEING_CANDIDATE_PROFILES["747sp"].alternativeStructuralReference.mtowKg,315700);assert.equal(BOEING_CANDIDATE_PROFILES["747sp"].mtowKg,317515);assert.equal(reviewBoeingCandidate(getAircraft("717-200")),null);});

test("legacy activation inventory keeps incompatible cabins out of the isolated matrix",()=>{const blocked=BOEING_LEGACY_IDS.filter(id=>reviewBoeingCandidate(getAircraft(id)).cabinMigrationRequired).sort();assert.deepEqual(blocked,["737-max-10","737-max-8","747sp"]);assert.equal(BOEING_LEGACY_IDS.length-blocked.length,33);for(const id of blocked){const p=reviewBoeingCandidate(getAircraft(id));assert.ok(p.currentSeats>p.maxCandidatePassengers);assert.ok(p.activationBlocked);}});

import {boeingCandidateAcceptance} from "../src/boeingCandidateAcceptance.js";
test("pinned Boeing evidence is distinct from live activation; all 36 candidates accounted for",()=>{const counts={};for(const id of BOEING_LEGACY_IDS){const e=boeingCandidateAcceptance(id),a=getAircraft(id),p=reviewBoeingCandidate(a);assert.ok(e);assert.equal(e.productionActive,boeingProfileReleased(id));assert.equal(p.activationBlocked,!boeingProfileReleased(id));assert.deepEqual(p.acceptance,e);counts[e.status]=(counts[e.status]||0)+1;assert.equal(a.structuralMzfwKg,boeingProfileReleased(id)?p.structuralMzfwKg:null);}assert.deepEqual(counts,{"current-fixture-passed":32,"cabin-payload-conflict":3,"airport-preflight-blocked":1});assert.equal(boeingCandidateAcceptance("717-200"),null);});

test("32 released legacy profiles use new motion only for v7; four unresolved profiles keep old calibration",()=>{assert.equal(BOEING_ACTIVATED_IDS.length,32);assert.deepEqual(BOEING_LEGACY_IDS.filter(id=>!boeingProfileReleased(id)).sort(),["737-max-10","737-max-8","747-8","747sp"]);for(const id of BOEING_LEGACY_IDS){const a=getAircraft(id),old=BOEING_LEGACY_PERFORMANCE_PROFILES[id],p=reviewBoeingCandidate(a);assert.equal(a.lengthM,old.lengthM);assert.equal(a.wingspanM,old.wingspanM);assert.equal(a.rangeNm,old.rangeNm);assert.equal(a.cruiseMach,old.cruiseMach);assert.equal(performanceProfile(id,5).rotationKt,undefined);assert.deepEqual(performanceProfile(id,5),performanceProfile(id,6));if(boeingProfileReleased(id)){assert.equal(a.boeingProfileActive,true);assert.equal(a.proposedGamePriceUsd,a.gamePriceUsd);assert.equal(performanceProfile(id,7).rotationKt,p.rotationKt);assert.equal(towerTakeoffProfile(id,7).targetKt,p.rotationKt);assert.equal(towerTakeoffProfile(id,5).targetKt,a.wingspanM>=70?165:a.wingspanM>=45?155:145);assert.deepEqual(towerTakeoffProfile(id,6),towerTakeoffProfile(id,5));assert.ok(xpStagedAircraftSupported(id));assert.ok(weightBalance(a,{passengers:a.maxPassengers,cargoKg:a.cargoKg}).withinKnownLimits);}else{assert.equal(a.boeingProfileActive,undefined);assert.deepEqual(performanceProfile(id,5),performanceProfile(id,7));}}});
