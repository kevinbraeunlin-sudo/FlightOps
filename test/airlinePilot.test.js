import test from "node:test";
import assert from "node:assert/strict";
import {airlinePilotScenario,initAirlinePilot} from "../src/airlinePilot.js";
import {planProgressiveRotations} from "../src/progressiveRotation.js";
const from=Date.UTC(2026,11,14,6),to=from+6*3600000;
const a={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,elevationFt:1487,zone:"UTC"};
const b={id:2,ident:"EDDS",icao:"EDDS",iata:"STR",name:"Stuttgart",lat:48.69,lng:9.22,elevationFt:1276,zone:"UTC"};
const fleet=[{id:91,modelId:"a320neo",registration:"D-TEST",location:a,acquiredAt:from-86400000}];
const leg=(id,origin,destination,departure,extra={})=>({id,origin,destination,departure,flightNumber:String(id),days:[0],timeBasis:"utc",enabled:true,modelIds:["a320neo"],blockMinutes:60,...extra});
const profile={airlineIcao:"DLH",homebase:a,fleet,routes:[leg(112,a,b,"07:30"),leg(113,b,a,"10:00",{returnOfId:112})],groundProfiles:[],blockHistory:[]};
test("airline pilot keeps real profile IDs, date and route times without fictional assignments or save changes",()=>{
 const before=JSON.stringify(profile),s=airlinePilotScenario(profile,from,to);
 assert.equal(JSON.stringify(profile),before);assert.notEqual(s.profile,profile);
 assert.equal(s.from,from);assert.equal(s.to,to);assert.deepEqual(s.mappedAirports.map(a=>a.id),[1,2]);assert.equal(s.carriers[91],"DLH");assert.equal(s.assignments,undefined);
 const plan=planProgressiveRotations(s.profile,null,from,to);
 assert.deepEqual(plan.rows.map(r=>[r.routeId,r.aircraftId,r.scheduled]),[[112,91,from+90*60000],[113,91,from+240*60000]]);
 s.profile.routes[0].departure="08:00";assert.equal(profile.routes[0].departure,"07:30");
});
test("pilot rejects existing operations, future deliveries, missing infrastructure and invalid time horizon",()=>{
 assert.throws(()=>airlinePilotScenario({...profile,dispatch:{flights:[{}]}},from,to),/verified migration/);
 assert.throws(()=>airlinePilotScenario({...profile,dispatch:{tails:[{last:{}}]}},from,to),/verified migration/);
 assert.throws(()=>airlinePilotScenario({...profile,dispatch:{gateState:{occupied:[{}]}}},from,to),/verified migration/);
 assert.throws(()=>airlinePilotScenario({...profile,fleet:[{...fleet[0],acquiredAt:from+60000}]},from,to),/delivered/);
 assert.throws(()=>airlinePilotScenario(profile,from,to+86400000),/horizon/);
 assert.throws(()=>airlinePilotScenario({...profile,routes:[]},from,to),/No active flight/);
 assert.throws(()=>initAirlinePilot(profile,{ground:{},runways:{}},from,to),/verified airport/);
});
