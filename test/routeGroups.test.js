import test from "node:test";
import assert from "node:assert/strict";
import {groupRoutes,groupRotations,suggestFlightNumber,weeklyFlights,openRoutePair} from "../src/routeGroups.js";
import {groupAircraft,aircraftFamily} from "../src/aircraftGroups.js";
import {AIRCRAFT,getAircraft} from "../src/aircraft.js";
const a={id:1,iata:"MUC"},b={id:2,iata:"LHR"},c={id:3,iata:"CDG"};
const r={id:1,origin:a,destination:b,flightNumber:"100",days:[0,1],enabled:true},back={...r,id:2,origin:b,destination:a,returnOfId:1,flightNumber:"101"},unlinked={...back,id:3,returnOfId:null,flightNumber:"102"},other={...r,id:4,destination:c,flightNumber:"103",enabled:false};
test("group directional legs into routes; only explicit links form rotations",()=>{const groups=groupRoutes([back,r,unlinked,other],1),g=groups.find(g=>g.destination.id===2);assert.equal(groups.length,2);assert.equal(g.origin.id,1);assert.equal(g.weekly,4);assert.deepEqual(groupRotations(g.legs).map(x=>x.map(r=>r.id)),[[1,2],[3]]);assert.equal(suggestFlightNumber([r,back,unlinked,other],true),"104");});
test("market groups each model once and separates CEO and NEO",()=>{assert.equal(aircraftFamily(getAircraft("a318-100")),"A320 Family");assert.equal(aircraftFamily(getAircraft("a321neo")),"A320neo Family");assert.equal(groupAircraft(AIRCRAFT).flatMap(g=>g.models).length,AIRCRAFT.length);});

test("daily round trips count as seven flights, independent flights remain separate",()=>{const days=[0,1,2,3,4,5,6],out={...r,days},ret={...back,days:[1,2,3,4,5,6,0]};assert.equal(groupRoutes([out,ret],1)[0].weekly,7);assert.equal(groupRoutes([out,ret,{...out,id:5},{...ret,id:6,returnOfId:5}],1)[0].weekly,14);assert.equal(groupRoutes([out,ret,{...unlinked,days}],1)[0].weekly,14);assert.equal(weeklyFlights([out,{...ret,enabled:false}]),7);assert.equal(weeklyFlights([{...out,enabled:false},{...ret,enabled:false}]),0);assert.equal(weeklyFlights([out,{...ret,days:[1,2]}]),7);});

test("opening an independent route does not create a flight, require a fleet or spend money",()=>{
 const from={...a,ident:"EDDM",icao:"EDDM",name:"Munich",lat:48.35,lng:11.78,zone:"Europe/Berlin"},to={...b,ident:"EGLL",icao:"EGLL",name:"London",lat:51.47,lng:-0.45,zone:"Europe/London"};
 const profile={fleet:[],routes:[],balance:12345};const opened=openRoutePair(profile,from,to);
 assert.equal(opened.balance,profile.balance);assert.equal(opened.routes,profile.routes);assert.equal(opened.fleet,profile.fleet);assert.equal(groupRoutes([],from.id,opened.openedRoutes)[0].legs.length,0);assert.equal(openRoutePair(opened,to,from),opened);
});
