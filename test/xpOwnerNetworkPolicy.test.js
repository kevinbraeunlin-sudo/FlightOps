import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft} from "../src/aircraft.js";
import {xpStagedAircraftSupported} from "../src/xpStagedAircraft.js";
import {requiredDepartureTow,surfaceRunwayAllowed} from "../src/airportSurfacePolicy.js";
import {airportAdmission} from "../src/airportAdmission.js";

test("A380 native geometry diagnostic uses its own Code F profile but grants no airport admission",()=>{
 assert.equal(getAircraft("a380-800").wingspanM,79.75);
 assert.equal(getAircraft("a380-800").lengthM,72.57);
 assert.ok(xpStagedAircraftSupported("a380-800"));
 assert.ok(xpStagedAircraftSupported("787-9"));assert.ok(xpStagedAircraftSupported("777-300er"));
 assert.equal(xpStagedAircraftSupported("not-a-model"),false);
 assert.equal(airportAdmission.supports({id:4731,icao:"MMMX"},"a380-800","departure"),false);
 assert.equal(airportAdmission.isAdmitted({id:2218,icao:"EDDM"}),false);
});
test("native terminal-qualified MMMX labels cannot bypass existing special towing rule",()=>{
 const a={icao:"MMMX"};
 for(const label of ["33A","35A","T1 Gate 33A","T1 Gate 35A"]){
  assert.ok(requiredDepartureTow(a,{label},"a380-800"));assert.ok(requiredDepartureTow(a,{label},"747-8"));
  assert.equal(requiredDepartureTow(a,{label},"777-300er"),false);
  assert.equal(requiredDepartureTow({icao:"EDDM"},{label},"a380-800"),false);
 }
 assert.equal(requiredDepartureTow(a,{label:"T2 Gate 67"},"a380-800"),false);
 assert.equal(surfaceRunwayAllowed(a,"05L","a380-800"),false);
 assert.equal(surfaceRunwayAllowed(a,"05R","a380-800"),true);
});
