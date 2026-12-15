import test from "node:test";
import assert from "node:assert/strict";
import {makeRoutePattern} from "../src/weeklyRoutePatterns.js";
import {findRouteWindows,aircraftHubWindows} from "../src/routeAvailability.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
const MIN=60000,DAY=86400000,start=Date.UTC(2026,11,14),cycle={cycleMinutes:120,returnOffset:60};
test("preferred slot occupied, next same-day slot covers complete rotation",()=>{
 const pattern=makeRoutePattern([9*60],cycle),pool={matching:1,complete:true,windows:[{id:1,start:start+10*60*MIN,end:start+13*60*MIN}]};
 const x=findRouteWindows(pattern,start,start,pool);
 assert.equal(x.originalCovered,0);assert.equal(x.covered,1);assert.equal(x.rows[0].departure,start+10*60*MIN);assert.equal(x.additional,0);
});
test("no overlapping use and unknown horizon cannot manufacture a purchase recommendation",()=>{
 const pattern=makeRoutePattern([9*60,10*60],cycle),pool={matching:2,complete:false,windows:[{id:1,start,end:start+DAY}]};
 const x=findRouteWindows(pattern,start,start,pool);assert.equal(x.covered,1);assert.equal(x.additional,0);assert.equal(x.complete,false);
});
test("a gap must be at the hub and include the return and turnaround",()=>{
 const model=getAircraft("a320neo"),cabin=defaultCabin(model),a={id:1,modelId:model.id,cabin,location:{id:1},acquiredAt:0};
 const source={active:true,uncertain:false,until:start+DAY,tails:[{id:1,airportId:1,phase:"Parked"}],records:[{aircraftId:1,originId:1,destinationId:2,scheduled:start+9*60*MIN,estimatedReady:start+12*60*MIN,actual:{}}]};
 const pool=aircraftHubWindows({fleet:[a],routes:[]},source,model,cabin,1,start,start+DAY);
 assert.deepEqual(pool.windows,[{id:1,start,end:start+9*60*MIN}]);
});

test("shifted pattern retains new departure and return weekdays",()=>{
 const pattern=makeRoutePattern([9*60],{cycleMinutes:900,returnOffset:780});
 const x=findRouteWindows(pattern,start,start,{matching:1,complete:true,windows:[{id:1,start:start+12*60*MIN,end:start+28*60*MIN}]});
 assert.equal(x.pattern.starts[0],12*60);assert.equal(x.pattern.backCounts[1],1);assert.equal(x.pattern.backCounts[0],0);assert.equal(x.covered,1);
});
