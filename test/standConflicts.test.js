import test from "node:test";
import assert from "node:assert/strict";
import {standsConflict,adjacentStandConflict} from "../src/standConflicts.js";
import {getAircraft} from "../src/aircraft.js";
import {selectStand} from "../src/gatePlanning.js";
// Physical lead-in endpoints from FlightOps EDDM package (202A/202B).
const a={id:"way/511525975",label:"202A",position:{lat:48.358481,lng:11.7920471},heading:263,maxWingspanM:80,remote:false};
const b={...a,id:"way/511525976",label:"202B",position:{lat:48.3583909,lng:11.7920711}};
const far={...a,id:"way/511525974",label:"201A",position:{lat:48.3588861,lng:11.7918571}};
const narrow=getAircraft("a320-200"),wide=getAircraft("a350-900");
test("Munich 202A and 202B cannot hold two A320s in either order",()=>{
 assert.ok(standsConflict(a,narrow,b,narrow));
 assert.ok(standsConflict(b,narrow,a,narrow));
 assert.equal(standsConflict(a,narrow,far,narrow),false);
});
test("clearance is size-dependent and respects aircraft orientation",()=>{
 const c={...a,id:"way/99",position:{lat:a.position.lat+40/110574,lng:a.position.lng},heading:90},d={...a,heading:90};
 assert.equal(standsConflict(d,narrow,c,narrow),false);
 assert.ok(standsConflict(d,wide,c,narrow));
 const long={wingspanM:10,lengthM:50},short={wingspanM:10,lengthM:10};
 assert.equal(standsConflict(d,long,c,short),false);
 assert.ok(standsConflict({...d,heading:0},long,{...c,position:{...c.position,lat:a.position.lat+25/110574}},short));
});
test("airport scope, ignored own aircraft and same stand identity are respected",()=>{
 const entries=[{airportId:1,aircraftId:1,stand:a}];
 assert.equal(adjacentStandConflict(b,narrow,entries,1,()=>narrow),entries[0]);
 assert.equal(adjacentStandConflict(b,narrow,entries,2,()=>narrow),null);
 assert.equal(adjacentStandConflict(b,narrow,entries,1,()=>narrow,()=>true),null);
 assert.ok(standsConflict(a,null,a,null));
});
test("arrival gate allocation skips a physically blocked neighbor, including reservations",()=>{
 const p={fleet:[{id:1,modelId:"a320-200"},{id:2,modelId:"a320-200"}]};
 const occ=[{airportId:1,aircraftId:1,stand:a}],res=[{...occ[0],routeId:5,scheduled:0}];
 assert.equal(selectStand(p,1,2,0,[b,far],occ,[]),far);
 assert.equal(selectStand(p,1,2,0,[b],occ,[]),null);
 assert.equal(selectStand(p,1,2,0,[b,far],[],res),far);
 assert.equal(selectStand(p,1,2,0,[b],[],[]),b);
});
