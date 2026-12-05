import test from "node:test";
import assert from "node:assert/strict";
import {trafficAlternative,predictedTaxiTraffic,taxiOverlay,selectedTaxiRoute,validateTaxiRouteInfo,taxiRouteInfo} from "../src/groundTraffic.js";
const points=[{lat:48,lng:11},{lat:48,lng:11.01}],plan=(edges,durationMs=300000,status="preferred")=>({points,durationMs,taxiRoute:{edges,status}});
const busy=[{start:0,end:300000,edges:["1:2"]}];
test("preference remains default without traffic; accept a short clear detour only",()=>{
 const base=plan(["1:2"]);
 assert.equal(trafficAlternative(base,[],0,()=>assert.fail()),base);
 assert.equal(trafficAlternative(base,busy,400000,()=>assert.fail()),base);
 const alternate=trafficAlternative(base,busy,0,blocked=>{assert.deepEqual(blocked,["1:2","2:1"]);return plan(["3:4"],340000,"automatic");});
 assert.equal(alternate.taxiRoute.status,"traffic-alternative");assert.deepEqual(alternate.taxiRoute.preferredPoints,points);assert.equal(base.taxiRoute.status,"preferred");
 assert.equal(trafficAlternative(base,busy,0,()=>plan(["3:4"],400000)),base);
 assert.equal(trafficAlternative(base,busy,0,()=>plan(["1:2"],300000)),base);
 assert.equal(trafficAlternative(base,busy,0,()=>null),base);
});
test("traffic is airport and aircraft scoped; old plans do not fabricate edge occupancy",()=>{
 const f={aircraftId:1,origin:{id:5},destination:{id:6},departure:0,arrival:600000,groundDeparture:plan(["1:2"]),groundArrival:plan(["3:4"])};
 assert.deepEqual(predictedTaxiTraffic([f],5,2),busy);assert.deepEqual(predictedTaxiTraffic([f],5,1),[]);
 assert.deepEqual(predictedTaxiTraffic([f],6,2),[{start:300000,end:600000,edges:["3:4"]}]);
 assert.deepEqual(predictedTaxiTraffic([{...f,groundDeparture:{points,durationMs:300000}}],5,2),[]);
});
test("route info survives save validation and selected overlay distinguishes preferred and actual",()=>{
 const base=plan(["1:2"]),alt=trafficAlternative(base,busy,0,()=>plan(["3:4"],320000,"automatic"));
 assert.deepEqual(validateTaxiRouteInfo(alt.taxiRoute),{taxiRoute:alt.taxiRoute});assert.deepEqual(validateTaxiRouteInfo(null),{});
 assert.throws(()=>validateTaxiRouteInfo({status:"invented",edges:[]}));
 assert.deepEqual(taxiRouteInfo({edges:[{from:2,to:1}]},{rank:1}),{status:"preferred",edges:["1:2"]});
 const route=selectedTaxiRoute({phase:"Taxi-out",motionFlight:{groundDeparture:alt}});
 assert.equal(route.status,"traffic-alternative");assert.deepEqual(taxiOverlay(route).features.map(f=>f.properties.kind),["preferred","actual"]);
 assert.equal(selectedTaxiRoute({phase:"Climb",motionFlight:{groundDeparture:alt}}),null);
 assert.equal(selectedTaxiRoute({parked:true,phase:"Parked"}),null);
});
