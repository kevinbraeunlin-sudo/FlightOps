import test from "node:test";import assert from "node:assert/strict";
import {groundOccupancy} from "../src/groundOccupancy.js";
const a={id:1,ident:"AAAA"},b={id:2,ident:"BBBB"},nodes={1:{lat:0,lon:0},2:{lat:0,lon:.002},3:{lat:.002,lon:.002}},data={graph:{nodes,edges:[{from:1,to:2,kind:"taxiway"},{from:2,to:3,kind:"taxiway"}]}},ground={1:data,2:data};
const marker=(id,lng,heading=90,extra={})=>({id,lat:0,lng,heading,airborne:false,phase:"Taxi-out",number:"F"+id,motionFlight:{origin:a,destination:b,groundDeparture:{taxiRoute:{edges:["1:2"]}}},...extra});
test("occupancy uses current positions rather than the whole planned route; opposing and following detected",()=>{
 const s=groundOccupancy([marker(1,.0005),marker(2,.001,270),marker(3,.0013)],ground,123);
 assert.equal(s.at,123);assert.equal(s.occupied.length,1);assert.deepEqual(s.occupied[0].aircraftIds,[1,2,3]);assert.equal(s.conflicts.find(x=>x.aircraftIds.join()==="1,2").kind,"opposing");assert.equal(s.conflicts.find(x=>x.aircraftIds.join()==="1,3").kind,"following");
 const far=groundOccupancy([marker(1,0),marker(2,.002)],ground,124);assert.equal(far.conflicts.length,0);
});
test("junction and proximity are distinct; parked, airborne and other airports do not interact",()=>{
 const cross=marker(2,.002,0,{lat:.0002,motionFlight:{origin:a,destination:b,groundDeparture:{taxiRoute:{edges:["2:3"]}}}});
 const other=marker(3,.0018,90,{motionFlight:{origin:b,groundDeparture:{taxiRoute:{edges:["1:2"]}}}});
 const s=groundOccupancy([marker(1,.0018),cross,other,marker(4,.0018,90,{parked:true}),marker(5,.0018,90,{airborne:true})],ground,125);
 assert.equal(s.aircraft.length,3);assert.equal(s.conflicts.length,1);assert.equal(s.conflicts[0].kind,"junction");assert.equal(s.occupied.length,3);
 const missing=groundOccupancy([marker(1,0),marker(2,.0002)],{},126);assert.equal(missing.unlocated,2);assert.equal(missing.occupied.length,0);assert.equal(missing.conflicts[0].kind,"proximity");
});
test("arrival uses destination and an unknown edge never creates occupancy",()=>{
 const m=marker(1,.001,90,{phase:"Taxi-in",motionFlight:{origin:a,destination:b,groundArrival:{taxiRoute:{edges:["9:10"]}}}});
 const s=groundOccupancy([m],ground,127);assert.equal(s.aircraft[0].airportId,2);assert.equal(s.unlocated,1);assert.equal(s.occupied.length,0);
});

test("latitude broad phase preserves all candidate thresholds and original pair order",()=>{
 const markers=[marker(1,0,90,{lat:.0012}),marker(2,0,90,{lat:0}),marker(3,0,90,{lat:.0003}),marker(4,0,90,{lat:.002})];
 const s=groundOccupancy(markers,{},1);assert.equal(s.totalPairs,6);assert.ok(s.candidatePairs<6);assert.deepEqual(s.conflicts.map(c=>c.aircraftIds),[[2,3]]);
});
