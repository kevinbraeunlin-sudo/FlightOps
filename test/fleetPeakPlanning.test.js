import test from "node:test";import assert from "node:assert/strict";
import {peakIntervals,fleetPeakReview} from "../src/fleetPeakPlanning.js";
import {routeCycle} from "../src/weeklyRoutePatterns.js";
import {getAircraft} from "../src/aircraft.js";
import {saveGuidedWeek} from "../src/guidedRoutePlanning.js";
import {routeAvailabilitySource} from "../src/routeAvailability.js";
const D=86400000,M=60000,at=Date.UTC(2026,11,14),hub={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"Europe/Berlin"},a={id:2,ident:"EDDH",icao:"EDDH",iata:"HAM",name:"Hamburg",lat:53.63,lng:9.99,zone:"Europe/Berlin"},b={id:3,ident:"EDDB",icao:"EDDB",iata:"BER",name:"Berlin",lat:52.36,lng:13.50,zone:"Europe/Berlin"};
test("peak counts overlap across dates; touching intervals reuse the same aircraft",()=>{assert.deepEqual(peakIntervals([{start:0,end:10},{start:5,end:15},{start:15,end:20}],0,20),{peak:2,at:5});assert.equal(peakIntervals([{start:-4,end:10},{start:10,end:15}],0,20).peak,1);});
test("two simultaneous linked round trips on different routes require two aircraft, not four legs",()=>{let p={homebase:hub,operationsMode:"hub",routes:[],fleet:[{id:1,modelId:"a320neo",registration:"D-TEST",location:hub,acquiredAt:at}]};for(const spoke of [a,b]){const departure=at+9*60*M,c=routeCycle(p,hub,spoke,getAircraft("a320neo"));p=saveGuidedWeek(p,{confirmed:true,hub,spoke,rows:[{modelId:"a320neo",departure,returnDeparture:departure+c.returnOffset*M}]},1,at);}
 const source=routeAvailabilitySource(p,null,at,{extend:true}),before=JSON.stringify(p),report=fleetPeakReview(p,source,at);assert.equal(report.types[0].peak,2);assert.equal(report.types[0].reserve,-1);assert.equal(report.types[0].missing,1);assert.equal(JSON.stringify(p),before);});
