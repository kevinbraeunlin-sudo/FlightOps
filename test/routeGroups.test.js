import test from "node:test";
import assert from "node:assert/strict";
import {groupRoutes,groupRotations,suggestFlightNumber} from "../src/routeGroups.js";
import {groupAircraft,aircraftFamily} from "../src/aircraftGroups.js";
import {AIRCRAFT,getAircraft} from "../src/aircraft.js";
const a={id:1,iata:"MUC"},b={id:2,iata:"LHR"},c={id:3,iata:"CDG"};
const r={id:1,origin:a,destination:b,flightNumber:"100",days:[0,1],enabled:true},back={...r,id:2,origin:b,destination:a,returnOfId:1,flightNumber:"101"},unlinked={...back,id:3,returnOfId:null,flightNumber:"102"},other={...r,id:4,destination:c,flightNumber:"103",enabled:false};
test("group directional legs into routes; only explicit links form rotations",()=>{const groups=groupRoutes([back,r,unlinked,other],1),g=groups.find(g=>g.destination.id===2);assert.equal(groups.length,2);assert.equal(g.origin.id,1);assert.equal(g.weekly,6);assert.deepEqual(groupRotations(g.legs).map(x=>x.map(r=>r.id)),[[1,2],[3]]);assert.equal(suggestFlightNumber([r,back,unlinked,other],true),"104");});
test("market groups each model once and separates CEO and NEO",()=>{assert.equal(aircraftFamily(getAircraft("a318-100")),"A320 Family");assert.equal(aircraftFamily(getAircraft("a321neo")),"A320neo Family");assert.equal(groupAircraft(AIRCRAFT).flatMap(g=>g.models).length,AIRCRAFT.length);});
