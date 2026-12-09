import test from "node:test";
import assert from "node:assert/strict";
import {initialStandOccupancy,advanceGates} from "../src/gatePlanning.js";
import {initPoeAirportLab,poeLabTarget,advancePoeAirportLab,poeStandAccessShapes,poeStandPairClear,initialPoeStandOccupancy} from "../src/poeAirportLab.js";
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

test("Munich 223B/224B initial allocation rejects mutually obstructed pushback access",()=>{
 const airport={id:2218,icao:"EDDM",lat:48.353802,lng:11.7861};
 const a={position:{lat:48.3505363,lng:11.7933553},heading:263.40704323340094,accessPath:[{lat:48.3505363,lng:11.7933553},{lat:48.3506171,lng:11.7944073}]};
 const b={position:{lat:48.3501262,lng:11.7933454},heading:263.42486542016974,accessPath:[{lat:48.3501262,lng:11.7933454},{lat:48.3502129,lng:11.7944773}]};
 const first=poeStandAccessShapes(a,"737-800",airport),second=poeStandAccessShapes(b,"a321neo",airport);
 assert.ok(first&&second);
 assert.equal(poeStandPairClear(first,second),false);
 const far={...b,position:{...b.position,lat:b.position.lat-.002},accessPath:b.accessPath.map(p=>({...p,lat:p.lat-.002}))};
 assert.equal(poeStandPairClear(first,poeStandAccessShapes(far,"a321neo",airport)),true);
});
test("POE allocator preserves ordinary distant stand allocation and deterministic replay",()=>{
 const profile={...scenario.profile,fleet:scenario.profile.fleet.slice(0,3)};
 const stands={1:[stand(1,48.69),stand(2,48.692),stand(3,48.694)]};
 const out=initialPoeStandOccupancy(profile,DAY_START,stands);
 assert.equal(out.length,3);
 assert.deepEqual(out,initialPoeStandOccupancy(profile,DAY_START,stands));
 assert.deepEqual(initialPoeStandOccupancy(profile,DAY_START-1,stands),[]);
});
