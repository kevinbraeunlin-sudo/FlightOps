import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT,getAircraft} from "../src/aircraft.js";
import {AIRBUS_PROFILES,aircraftWingspan} from "../src/airbusProfiles.js";
import {weightBalance} from "../src/weightBalance.js";
import {defaultCabin,updateCabin,validateStoredCabin,cabinStats} from "../src/cabin.js";
import {aircraftDataReady} from "../src/fleet.js";
test("all 14 Airbus profiles are populated; structural limit is not invented",()=>{
 assert.equal(Object.keys(AIRBUS_PROFILES).length,14);
 for(const a of AIRCRAFT.filter(a=>a.maker==="Airbus")){assert.ok(a.emptyWeightKg>0);assert.ok(a.lengthM>0&&a.wingspanM>0);assert.equal(a.structuralMzfwKg,null);assert.equal(aircraftDataReady(a),false);assert.equal(defaultCabin(a).economy.count,a.maxPassengers);}
 assert.equal(getAircraft("a330-300").maxPassengers,441);assert.equal(getAircraft("a380-800").maxPassengers,854);assert.equal(getAircraft("a380-800").publishedMaxPassengers,779);
 assert.equal(aircraftWingspan(getAircraft("a320-200"),{wingtip:"sharklet"}),35.8);
});
test("A220 screenshot and known limits",()=>{
 const a=getAircraft("a220-300"),r=weightBalance(a,{passengers:160});
 assert.equal(r.passengerKg,12320);assert.equal(r.zeroFuelKg,49474);assert.equal(r.structuralVerified,false);assert.equal(r.withinKnownLimits,true);
 const heavy=weightBalance(a,{passengers:160,cargoKg:8400,fuelKg:17400});assert.ok(heavy.errors.includes("MTOW exceeded"));assert.ok(heavy.errors.includes("MLW exceeded at planned landing"));
 assert.equal(weightBalance(a,{passengers:160,fuelKg:10000,taxiFuelKg:200,tripFuelKg:5000}).landingKg,54274);
 assert.ok(weightBalance(a,{passengers:160,seatLimit:150}).errors.includes("Passenger limit exceeded"));
 assert.ok(weightBalance(a,{fuelKg:100,tripFuelKg:101}).errors.includes("Planned fuel burn exceeds loaded fuel"));
 assert.equal(weightBalance(getAircraft("737-800")),null);assert.throws(()=>weightBalance(a,{passengers:-1}));
});
test("legacy full cabins preserve premium seats and refill economy",()=>{
 for(const a of AIRCRAFT.filter(a=>a.maker==="Airbus"&&a.publishedMaxPassengers<a.maxPassengers)){
 const old={...a,maxPassengers:a.publishedMaxPassengers},c=updateCabin(old,defaultCabin(old),"business",{count:10}),next=validateStoredCabin(a,c);
 assert.equal(next.business.count,10);assert.ok(cabinStats(a,next).valid);assert.equal(next.economy.count-c.economy.count,a.maxPassengers-old.maxPassengers);
 }
});
