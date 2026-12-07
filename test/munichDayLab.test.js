import test from "node:test";import assert from "node:assert/strict";
import {createMunichDay,labWind,DAY_START,MIN,createTrafficEvidence,collectTrafficEvidence,trafficEvidenceReport} from "../src/munichDayLab.js";
import {getAircraft} from "../src/aircraft.js";
import {departuresBetween,startDispatch,advanceDispatch} from "../src/dispatcher.js";
const home={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.3538,lng:11.7861},rw=[{le:"08L",he:"26R"},{le:"08R",he:"26L"}];
test("fictional Munich day is deterministic, Airbus-only, multi-airline, all movements have dedicated compatible tails",()=>{
 const a=createMunichDay(home,rw),b=createMunichDay(home,rw);assert.deepEqual(a,b);assert.equal(a.profile.fleet.length,102);assert.equal(a.profile.routes.length,264);
 assert.ok(new Set(Object.values(a.carriers)).size>=9);assert.ok(a.profile.fleet.some(x=>x.modelId==="a380-800"));assert.ok(a.profile.fleet.some(x=>x.modelId==="a350-900"));
 assert.ok(a.profile.fleet.every(x=>getAircraft(x.modelId)?.maker==="Airbus"));
 assert.equal(departuresBetween(a.profile.routes,DAY_START-1,DAY_START+86400000-1).length,264);
 for(const r of a.profile.routes){const f=a.profile.fleet.find(f=>f.id===a.assignments[r.id]);assert.equal(f.modelId,r.modelIds[0]);assert.ok(r.origin.id===home.id||r.destination.id===home.id);}
 for(const f of a.profile.fleet){const legs=a.profile.routes.filter(r=>a.assignments[r.id]===f.id);assert.equal(legs[0].origin.id,f.location.id);for(let i=1;i<legs.length;i++)assert.equal(legs[i-1].destination.id,legs[i].origin.id);}
});
test("weather script uses distinct half-hour reports and optional fixed wind",()=>{
 assert.equal(labWind(DAY_START+779*MIN).direction,80);assert.equal(labWind(DAY_START+780*MIN).direction,260);assert.equal(labWind(DAY_START+781*MIN).observedAt,DAY_START+780*MIN);assert.equal(labWind(DAY_START+800*MIN,false).direction,80);
});
test("isolated tail assignment cannot swap another airline and requires mapped Munich ground path",()=>{
 const a=createMunichDay(home,rw),p={...a.profile,routes:[a.profile.routes[0]],fleet:a.profile.fleet.slice(0,2)},scheduled=DAY_START+300*MIN;
 const geometry=[{le:"08L",he:"26R",lePoint:{lat:48.35,lng:11.75},hePoint:{lat:48.35,lng:11.805},lengthFt:13123,surface:"CON",closed:false}];
 const d=advanceDispatch(p,startDispatch(p,DAY_START),scheduled,{munichLab:{airportId:home.id,assignments:a.assignments},runways:{[home.id]:geometry},wall:scheduled});
 assert.equal(d.flights.length,1);assert.equal(d.flights[0].aircraftId,null);assert.match(d.flights[0].reason,/mapped Munich stand/);
});

test("test-only assigned tail cannot be substituted by another compatible aircraft",()=>{
 const a=createMunichDay(home,rw),r=a.profile.routes[0],other={...a.profile.fleet[1],modelId:r.modelIds[0],location:home},p={...a.profile,routes:[r],fleet:[other]},scheduled=DAY_START+300*MIN;
 const d=advanceDispatch(p,startDispatch(p,DAY_START),scheduled,{munichLab:{airportId:home.id,assignments:a.assignments}});
 assert.equal(d.flights.length,1);assert.equal(d.flights[0].aircraftId,null);
});

test("3x repeats intact baseline rotations in the same waves, unique IDs and registrations",()=>{
 const a=createMunichDay(home,rw,1),b=createMunichDay(home,rw);
 assert.equal(a.profile.fleet.length,34);assert.equal(a.profile.routes.length,88);
 assert.deepEqual(b.profile.fleet.slice(0,34),a.profile.fleet);assert.deepEqual(b.profile.routes.slice(0,88),a.profile.routes);
 assert.equal(new Set(b.profile.fleet.map(x=>x.id)).size,102);assert.equal(new Set(b.profile.fleet.map(x=>x.registration)).size,102);
 assert.equal(new Set(b.profile.routes.map(x=>x.flightNumber)).size,264);
 assert.equal(b.profile.fleet.filter(a=>/^a350|^a380/.test(a.modelId)).length,24);
 const minutes=r=>Number(r.departure.slice(0,2))*60+Number(r.departure.slice(3));
 for(let copy=1;copy<=2;copy++)for(let i=0;i<88;i++){
  const old=a.profile.routes[i],next=b.profile.routes[copy*88+i];
  assert.equal(minutes(next)-minutes(old),copy*3);assert.equal(next.origin.id,old.origin.id);assert.equal(next.destination.id,old.destination.id);
  assert.equal(b.assignments[next.id],a.assignments[old.id]+copy*34);
 }
 assert.throws(()=>createMunichDay(home,rw,2));
});
test("observed planning actions are distinct per flight and persist after a successful retry",()=>{
 const e=createTrafficEvidence(),scheduled=DAY_START+300*MIN;
 const wait={routeId:1,scheduled,aircraftId:null,reason:"Taxi-out blocked: runway reserved · wait at gate"};
 collectTrafficEvidence(e,[wait],scheduled);collectTrafficEvidence(e,[wait],scheduled+MIN);
 collectTrafficEvidence(e,[{...wait,aircraftId:1,reason:"",groundDeparture:{trafficControl:{},taxiRoute:{status:"traffic-alternative"}}},{routeId:2,scheduled,aircraftId:null,reason:"Taxi-out blocked: no available mapped route · wait at gate"},{routeId:3,scheduled,aircraftId:null,reason:"No compatible aircraft at origin within 45 min"}],scheduled+2*MIN);
 const r=trafficEvidenceReport(e);assert.equal(r.affectedFlights,2);assert.equal(r.trafficWait,1);assert.equal(r.speedRegulated,1);assert.equal(r.alternativeRoute,1);assert.equal(r.routeUnavailable,1);assert.equal(r.events[0].reasons.length,1);assert.equal(r.events[0].firstAt,scheduled);
});
