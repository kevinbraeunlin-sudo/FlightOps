import test from "node:test";import assert from "node:assert/strict";
import {parseMetar,chooseRunway,windComponents,approachPoints,distance,bearing,offset,plannedPosition,phaseTimes,lockRunways,validateRunwayPlan} from "../src/runwayPlanning.js";
const wall=Date.UTC(2026,11,4,10),min=60000,west={lat:48.35,lng:11.75},east=offset(west,80,2.1),runways=[{le:"08L",he:"26R",lePoint:west,hePoint:east,lengthFt:13123,surface:"CON",closed:false}];
const wind=parseMetar("EDDM 040950Z 26012G20KT 9999 FEW030 05/01 Q1015","EDDM",wall);
test("METAR parsing checks age, station, calm, variable and month rollover",()=>{assert.equal(wind.direction,260);assert.equal(wind.speedKt,12);assert.equal(wind.gustKt,20);assert.equal(parseMetar("EDDM 040600Z 26012KT","EDDM",wall),null);assert.equal(parseMetar("EDDF 040950Z 26012KT","EDDM",wall),null);assert.equal(parseMetar("EDDM 040950Z VRB05KT","EDDM",wall).direction,null);assert.equal(parseMetar("EDDM 040950Z 00000KT","EDDM",wall).speedKt,0);assert.equal(parseMetar("EDDM 302350Z 08005KT","EDDM",Date.UTC(2026,11,1,0,5)).observedAt,Date.UTC(2026,10,30,23,50));});
test("wind selects reciprocal runway, closed and missing geometry excluded",()=>{const r=chooseRunway(runways,wind);assert.equal(r.ident,"26R");assert.ok(r.headwindKt>11.9);assert.equal(chooseRunway(runways,{...wind,direction:80}).ident,"08L");assert.equal(chooseRunway([{...runways[0],closed:true}],wind),null);assert.equal(chooseRunway([{...runways[0],hePoint:null}],wind),null);assert.equal(chooseRunway(runways,null,80).ident,"08L");});
test("12 NM final and downwind alignment",()=>{const r=chooseRunway(runways,wind),a=approachPoints(r,offset(east,90,25));assert.ok(Math.abs(distance(a.final,r.threshold)-12)<1e-6);assert.ok(Math.abs(((bearing(a.final,r.threshold)-r.heading+540)%360)-180)<.5);assert.ok(Math.abs(((bearing(a.start,a.base)-r.heading+360)%360)-180)<2);assert.ok(Math.abs(distance(a.base,a.final)-4)<1e-6);});
test("arrival locks later, preserves approach geometry and existing times",()=>{const f={origin:{id:1,...offset(west,270,120)},destination:{id:2,...west},departure:wall,arrival:wall+60*min,runwayPlan:{departureLocked:false,arrivalLocked:false,departure:null,arrival:null}},env={wall,runways:{1:runways,2:runways},winds:{1:wind,2:wind}},d=lockRunways(f,wall,env);assert.equal(d.runwayPlan.departure.ident,"26R");assert.equal(d.runwayPlan.arrivalLocked,false);const start=phaseTimes(f).approachStart,changed={...env,winds:{1:wind,2:{...wind,direction:80}}},a=lockRunways(d,start,changed);assert.equal(a.runwayPlan.arrival.ident,"08L");assert.deepEqual(lockRunways(a,f.arrival,env),a);assert.deepEqual(validateRunwayPlan(a.runwayPlan),a.runwayPlan);const before=plannedPosition(d,start-1),after=plannedPosition(a,start);assert.ok(distance(before,after)<.01);const phases=new Set();for(let t=wall;t<=f.arrival;t+=10000)phases.add(plannedPosition(a,t).phase);for(const phase of ["Takeoff","Climb","En route","Downwind","Base","Final","Landing"])assert.ok(phases.has(phase),phase);});

import {startDispatch,advanceDispatch,validateDispatch,dispatchView} from "../src/dispatcher.js";
test("dispatcher persists selected runway and locks arrival with later METAR",()=>{
 const a={id:1,ident:"AAAA",name:"Airport A",icao:"AAAA",iata:"",lat:48.35,lng:10,zone:"UTC"},b={id:2,ident:"EDDM",name:"Airport B",icao:"EDDM",iata:"MUC",...west,zone:"UTC"};
 const from={...runways[0],lePoint:{lat:a.lat,lng:a.lng},hePoint:offset(a,80,2.1)};
 const fleet=[{id:1,modelId:"a318-100",location:a,acquiredAt:wall,registration:"D-TEST"}],profile={airlineIcao:"DLH",fleet,routes:[{id:1,origin:a,destination:b,flightNumber:"100",departure:"10:00",days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true}]};
 const env={wall,runways:{1:[from],2:runways},winds:{1:wind,2:wind}},first=advanceDispatch(profile,startDispatch(profile,wall),wall,env);
 assert.equal(first.flights[0].runwayPlan.departure.ident,"26R");assert.equal(first.flights[0].runwayPlan.arrivalLocked,false);
 const later={...env,wall:wall+40*min,winds:{1:wind,2:{...wind,direction:80,observedAt:wall+30*min}}};
 const updated=advanceDispatch(profile,first,wall+40*min,later),saved=validateDispatch(JSON.parse(JSON.stringify(updated)),fleet);
 assert.equal(saved.tails[0].last.runwayPlan.arrival.ident,"08L");assert.deepEqual(saved.tails[0].last.runwayPlan,saved.flights[0].runwayPlan);
 const final=advanceDispatch(profile,saved,wall+55*min,env);
 assert.equal(final.flights[0].runwayPlan.arrival.ident,"08L");assert.equal(dispatchView({...profile,dispatch:final},wall+55*min,final).markers[0].runway,"08L");
});
test("paved airport runway codes and stale METAR fallback",()=>{const grass={...runways[0],surface:"GRS",lengthFt:20000,le:"08R",he:"26L"};assert.equal(chooseRunway([grass,runways[0]],wind).ident,"26R");assert.equal(parseMetar("EDDM 040950Z 260999KT","EDDM",wall),null);});

import {departureMotion} from "../src/runwayPlanning.js";import {animatedAircraft,motionTime} from "../src/aircraftMotion.js";
test("takeoff accelerates, rotates within a minute and does not jump into climb",()=>{
 const dep=chooseRunway(runways,wind),f={origin:west,destination:offset(west,270,120),departure:wall,arrival:wall+60*min,runwayPlan:{departure:dep,arrival:null}},m=departureMotion(dep);
 const p0=plannedPosition(f,wall),p1=plannedPosition(f,wall+10000),p2=plannedPosition(f,wall+20000),p3=plannedPosition(f,wall+60000);
 assert.equal(p0.groundSpeedKt,0);assert.ok(p2.groundSpeedKt>p1.groundSpeedKt);assert.ok(distance(p1,p2)>distance(p0,p1)*2.9);assert.equal(p3.phase,"Climb");assert.equal(p3.airborne,true);assert.ok(m.rotationDistance<distance(dep.threshold,dep.opposite));
 assert.ok(distance(plannedPosition(f,wall+m.seconds*1000-1),plannedPosition(f,wall+m.seconds*1000+1))<.001);
 const end=phaseTimes(f).climbEnd;assert.ok(distance(plannedPosition(f,end-1),plannedPosition(f,end+1))<.001);
 assert.equal(plannedPosition({...f,arrival:wall+120*min},wall+60000).phase,"Climb");
});
test("render motion advances fractional seconds, respects pause and clamps stale snapshots",()=>{
 const f={origin:west,destination:offset(west,270,120),departure:wall,arrival:wall+60*min,runwayPlan:{departure:chooseRunway(runways,wind),arrival:null}},a={motionFlight:f},clock={at:wall+10000,wall,running:true};
 const p=animatedAircraft(a,clock,wall),q=animatedAircraft(a,clock,wall+250);assert.ok(distance(p,q)>0);
 assert.deepEqual(animatedAircraft(a,{...clock,running:false},wall+900),p);assert.equal(motionTime(clock,wall+10000),clock.at+1500);
});

import {airportRunwayCandidates,runwayAllowed} from "../src/runwayPlanning.js";import {selectPerformanceRunways} from "../src/flightPerformance.js";
test("Frankfurt restricts runway direction by movement type before ranking; other airports unchanged",()=>{const a={id:1,icao:"EDDF",...west},b={id:2,icao:"EDDF",...east},south={...runways[0],le:"18",he:"36",hePoint:offset(west,180,2.1)},northwest={...runways[0],le:"07L",he:"25R"},center={...runways[0],le:"07C",he:"25C"};const env={wall,runways:{1:[south,northwest,center],2:[south,northwest,center]},winds:{1:{...wind,direction:0},2:{...wind,direction:180}}};const dep=airportRunwayCandidates(a,0,"departure",env),arr=airportRunwayCandidates(b,180,"arrival",env);assert.ok(dep.some(x=>x.ident==="18"));assert.ok(dep.every(x=>!["36","07L","25R"].includes(x.ident)));assert.ok(arr.every(x=>!["18","36"].includes(x.ident)));assert.equal(runwayAllowed("OTHER","36","departure"),true);const plan=selectPerformanceRunways(a,b,env);assert.ok(dep.some(x=>x.ident===plan.departure.ident));assert.ok(arr.some(x=>x.ident===plan.arrival.ident));assert.equal(chooseRunway([south],wind,0,{airport:a,operation:"arrival"}),null);});
