import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft,IF_PASSENGER_LIMITS} from "../src/aircraft.js";
import {genericLivery} from "../src/liveryCatalog.js";
import {aircraftIconSize,aircraftIconPath} from "../src/aircraftIcons.js";
import {defaultCabin,cabinStats} from "../src/cabin.js";
import {defaultGroundTiming} from "../src/groundTiming.js";
import {groundSpeedProfile} from "../src/groundSpeedProfiles.js";
import {performanceProfile,cruisePredictions} from "../src/flightPerformance.js";
import {purchaseAircraft} from "../src/fleet.js";
test("all Dash 8 models are purchasable, correctly scaled and independently configured",()=>{
 const now=Date.UTC(2026,11,12),homebase={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"Europe/Berlin"};
 let profile={homebase,airlineIcao:"DLH",startingCapital:null,balance:null,fleet:[]};
 for(const [suffix,icao,seats,length,span] of [["100","DH8A",37,22.25,25.89],["200","DH8B",37,22.25,25.89],["300","DH8C",50,25.68,27.43],["q400","DH8D",89,32.83,28.42]]){
  const id="dash-8-"+suffix,m=getAircraft(id),native=suffix!=="q400";
  assert.ok(m.marketEligible);
  assert.equal(!!m.flightOpsNative,native);
  assert.equal(Object.hasOwn(IF_PASSENGER_LIMITS,id),!native);
  assert.equal(cabinStats(m,defaultCabin(m)).total,seats);
  assert.equal(aircraftIconPath(icao),"aircraft-icons/"+icao+".png");
  const size=aircraftIconSize(icao,.5,90,{ground:true});
  assert.ok(Math.abs(size.widthPx-span*2)<1e-8);
  assert.ok(Math.abs(size.heightPx-length*2)<1e-8);
  assert.ok(defaultGroundTiming(id).turnaround>0);
  assert.ok(groundSpeedProfile(id));
  assert.ok(performanceProfile(id).cruiseMach<.6);
  assert.ok(cruisePredictions(homebase,{...homebase,id:2,lat:53.63,lng:9.99},id).length);
  assert.equal(!!genericLivery(m),!native);
  profile=purchaseAircraft(profile,{modelId:id,registration:"D-D"+icao,liveryId:null},now);
 }
 assert.equal(profile.fleet.length,4);
});
test("regional generic images match the exact model and existing CRJ900 IDs stay stable",()=>{
 for(const [id,icao] of [["crj-200","CRJ2"],["crj-700","CRJ7"],["crj-900","CRJ9"],["crj-1000","CRJX"],["dash-8-q400","DH8D"]]){
  const m=getAircraft(id);assert.equal(genericLivery(m).image,"images/"+icao+"/generic.png");
 }
 const m=getAircraft("crj-900");
 assert.equal(m.liveries.find(l=>l.id==="crj-900-002").image,"images/CRJ9/lufthansa-cityline.png");
 assert.equal(m.liveries.find(l=>l.id==="crj-900-003").image,"images/CRJ9/lufthansa-cityline-2018.png");
});
