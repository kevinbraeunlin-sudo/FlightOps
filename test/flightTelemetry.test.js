import test from "node:test";import assert from "node:assert/strict";
import {aircraftLabel,flightTelemetry} from "../src/flightTelemetry.js";
import {offset,chooseRunway,plannedPosition,distance,phaseTimes} from "../src/runwayPlanning.js";
const t=Date.UTC(2026,11,4,10),origin={lat:48,lng:10,elevationFt:360},destination={...offset(origin,90,120),elevationFt:1276},runway=chooseRunway([{le:"09",he:"27",lePoint:origin,hePoint:offset(origin,90,2),lengthFt:12000,surface:"CON"}],null,90),f={origin,destination,departure:t,arrival:t+3600000,runwayPlan:{departure:runway,arrival:null}};
test("label progressively shows callsign, route and telemetry",()=>{const a={number:"DLH100",route:"FRA–STR",phase:"Climb",groundSpeedKt:250,altitudeFt:6420,altitudeReference:"MSL"};assert.equal(aircraftLabel(a,3),"DLH100");assert.equal(aircraftLabel(a,6),"DLH100 · FRA–STR");assert.equal(aircraftLabel(a,10.8),"DLH100 · FRA–STR\nClimb · 250 kt · ~6400 ft");assert.match(aircraftLabel({...a,altitudeReference:"REL"},8),/ft rel\./);});
test("takeoff starts at airport elevation and climb gains altitude",()=>{const a=flightTelemetry(f,t,plannedPosition(f,t)),b=flightTelemetry(f,t+60000,plannedPosition(f,t+60000));assert.equal(a.altitudeFt,360);assert.equal(a.altitudeReference,"MSL");assert.ok(b.altitudeFt>a.altitudeFt);assert.ok(b.groundSpeedKt>0);const old={...f,origin:{lat:48,lng:10}};assert.equal(flightTelemetry(old,t,plannedPosition(old,t)).altitudeReference,"REL");});
test("en route groundspeed matches distance traveled per second",()=>{const now=phaseTimes(f).climbEnd+60000,a=plannedPosition(f,now),b=plannedPosition(f,now+1000);assert.ok(Math.abs(distance(a,b)*3600-a.groundSpeedKt)<.01);});

test("parked label shows only registration, stand and active service countdown",()=>{const a={parked:true,registration:"D-UIAA",standLabel:"A1",phase:"Turnaround",turnaround:{label:"01:02:40"},groundSpeedKt:0};assert.equal(aircraftLabel(a,11.99),"");assert.equal(aircraftLabel(a,12),"D-UIAA · A1\n01:02:40");assert.equal(aircraftLabel({...a,phase:"Arrival service",turnaround:{label:"09:30"}},16),"D-UIAA · A1\n09:30");assert.equal(aircraftLabel({...a,phase:"Parked",turnaround:null},16),"D-UIAA · A1");});

test("legacy tow holding label identifies its actual blocker and clears after release",()=>{
 const a={number:"D-AIXA",route:"Tow 214 → 250",phase:"Holding",groundSpeedKt:0,groundTowActive:true,towBlockerRegistration:"D-AINA",towHoldReason:"aircraft protection area"};
 assert.match(aircraftLabel(a,16),/Blocked by D-AINA\naircraft protection area/);
 assert.doesNotMatch(aircraftLabel({...a,phase:"Under tow"},16),/Blocked by/);
 assert.doesNotMatch(aircraftLabel({...a,groundTowActive:false},16),/Blocked by/);
 const paused={...a,phase:"Under tow",towBlockerRegistration:null,towHoldReason:"Tow paused: mapped airport infrastructure unavailable"};
 assert.match(aircraftLabel(paused,16),/Tow paused: mapped airport infrastructure unavailable/);
 assert.doesNotMatch(aircraftLabel(paused,16),/Blocked by/);
 assert.doesNotMatch(aircraftLabel({...paused,towHoldReason:null},16),/Tow paused/);
});
