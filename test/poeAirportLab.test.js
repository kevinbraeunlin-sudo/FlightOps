import test from "node:test";
import assert from "node:assert/strict";
import {initialStandOccupancy,advanceGates} from "../src/gatePlanning.js";
import {initPoeAirportLab,poeLabTarget,advancePoeAirportLab} from "../src/poeAirportLab.js";
import {createAirportDay,DAY_START,DAY_END,MIN} from "../src/airportLabScenario.js";
const home={id:1,icao:"EDDS",iata:"STR",lat:48.69,lng:9.22,zone:"UTC"};
const runways=[{le:"07",he:"25",closed:false}];
const scenario=createAirportDay(home,runways,1,"EDDS");
const stand=(id,lat)=>({id:"way/"+id,label:"S"+id,remote:false,maxWingspanM:40,parkingVersion:2,position:{lat,lng:9.22},heading:90,nodeId:id+100,accessPath:[{lat,lng:9.22},{lat,lng:9.221}]});
test("shared initial allocator matches empty legacy gate state and never reserves future arrivals",()=>{
 const profile={...scenario.profile,fleet:scenario.profile.fleet.slice(0,3)},stands={1:[stand(1,48.69),stand(2,48.692),stand(3,48.694)]};
 const occupied=initialStandOccupancy(profile,DAY_START,stands);
 assert.equal(occupied.length,3);
 assert.equal(new Set(occupied.map(o=>o.stand.id)).size,3);
 assert.deepEqual(initialStandOccupancy(profile,DAY_START,stands),occupied);
 const previous={cursor:DAY_START-1,tails:profile.fleet.map(a=>({id:a.id,location:a.location,last:null})),flights:[]};
 const baseline=advanceGates(profile,previous,[],DAY_START,stands);
 assert.deepEqual(baseline.gateState,{occupied,reservations:[]});
 assert.deepEqual(initialStandOccupancy(profile,DAY_START-1,stands),[]);
});
test("no stand is fabricated for missing or incompatible geometry",()=>{
 const profile={...scenario.profile,fleet:scenario.profile.fleet.slice(0,2)};
 assert.deepEqual(initialStandOccupancy(profile,DAY_START,{1:[{...stand(1,48.69),position:undefined}]}),[]);
 assert.deepEqual(initialStandOccupancy(profile,DAY_START,{1:[{...stand(1,48.69),maxWingspanM:10}]}),[]);
 assert.equal(initialStandOccupancy(profile,DAY_START,{1:[stand(1,48.69)]}).length,1);
});
test("POE initializes directly from shared occupancy and owns its checkpoint",()=>{
 const env={stands:{1:[stand(1,48.69),stand(2,48.692)]},ground:{}};
 const state=initPoeAirportLab(scenario,env);
 assert.equal(state.groundMode,"live-outbound");assert.equal(state.cursor,DAY_START);
 assert.deepEqual(state.initialStands,Object.fromEntries(initialStandOccupancy(scenario.profile,DAY_START,env.stands).map(o=>[o.aircraftId,o.stand])));
 assert.equal(advancePoeAirportLab(state,scenario,env,DAY_START+999),state);
 assert.equal(poeLabTarget(DAY_START,DAY_START+1001),DAY_START+1000);
 assert.equal(poeLabTarget(DAY_START,DAY_END),DAY_START+60*MIN);
 assert.equal(poeLabTarget(DAY_END-1000,DAY_END+MIN),DAY_END);
 assert.throws(()=>poeLabTarget(DAY_START,DAY_START-1));
 assert.throws(()=>poeLabTarget(DAY_START,NaN));
});
