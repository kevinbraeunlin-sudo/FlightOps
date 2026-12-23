import test from "node:test";
import assert from "node:assert/strict";
import {trafficAlternative,predictedTaxiTraffic,taxiOverlay,selectedTaxiRoute,validateTaxiRouteInfo,taxiRouteInfo,selectDepartureVariant} from "../src/groundTraffic.js";
const points=[{lat:48,lng:11},{lat:48,lng:11.01}],plan=(edges,durationMs=300000,status="preferred")=>({points,durationMs,taxiRoute:{edges,status,preferredWayIds:status==="preferred"?["way/12"]:[]}});
const busy=[{start:0,end:300000,edges:["1:2"]}];
test("preference remains default without traffic; accept a short clear detour only",()=>{
 const base=plan(["1:2"]);
 assert.equal(trafficAlternative(base,[],0,()=>assert.fail()),base);
 assert.equal(trafficAlternative(base,busy,400000,()=>assert.fail()),base);
 const alternate=trafficAlternative(base,busy,0,blocked=>{assert.deepEqual(blocked,["1:2","2:1"]);return plan(["3:4"],340000,"automatic");});
 assert.equal(alternate.taxiRoute.status,"traffic-alternative");assert.deepEqual(alternate.taxiRoute.preferredWayIds,["way/12"]);assert.equal(base.taxiRoute.status,"preferred");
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
 assert.deepEqual(taxiRouteInfo({edges:[{from:2,to:1}]},{rank:1,wayIds:["way/12"]}),{status:"preferred",edges:["1:2"],directedEdges:["2:1"],preferredWayIds:["way/12"]});
 const route=selectedTaxiRoute({phase:"Taxi-out",motionFlight:{origin:{id:5},groundDeparture:alt}},null,{5:{features:[{id:"way/12",kind:"taxiway",geometry:points.map(p=>({lat:p.lat,lon:p.lng}))}]}});
 assert.equal(route.status,"traffic-alternative");assert.deepEqual(taxiOverlay(route).features.map(f=>f.properties.kind),["preferred","actual"]);
 assert.equal(selectedTaxiRoute({phase:"Climb",motionFlight:{groundDeparture:alt}}),null);
 assert.equal(selectedTaxiRoute({parked:true,phase:"Parked"}),null);
});

import {operatingTaxiOptions} from "../src/airportOperatingProfiles.js";
test("three alternative collectors remain highlighted exactly, no automatic connector or runway is painted",()=>{
 const profile={airportPreferences:[{airportId:5,operatingRules:[{name:"08L departure",flow:"08",direction:"departure",runwayEnd:"08L",standIds:[],collectionWayIds:["way/11","way/12","way/13"],wayIds:["way/14"]}]}]};
 const runway={ident:"08L",operatingFlow:"08"};
 assert.deepEqual(operatingTaxiOptions(profile,5,"departure",runway,"node/1"),[]);
 // The saved historical path retains its recorded overlay; do not reconstruct it from disabled preferences.
 const preferredWayIds=["way/11","way/12","way/13","way/14"],baseline={rank:60,wayIds:["way/11","way/14"],preferredWayIds};
 const info=taxiRouteInfo({edges:[{from:2,to:1,wayId:"way/99"}]},{rank:60,wayIds:["way/12","way/14"],preferredWayIds},baseline);
 assert.deepEqual(info.preferredWayIds,["way/11","way/12","way/13","way/14"]);
 const features=[11,12,13,14,99].map(n=>({id:"way/"+n,kind:"taxiway",geometry:[{lat:48,lon:n/100},{lat:48.01,lon:n/100}]}));
 const ground={5:{features}},f={origin:{id:5},runwayPlan:{departure:runway},groundDeparture:{points,durationMs:300000,taxiRoute:info}};
 const route=selectedTaxiRoute({phase:"Taxi-out",motionFlight:f},profile,ground);
 assert.deepEqual(route.preferred.map(l=>l.id),["way/11","way/12","way/13","way/14"]);
 assert.equal(taxiOverlay(route).features.length,5);
 assert.equal(taxiOverlay(route).features.at(-1).properties.kind,"actual");
 assert.equal(selectedTaxiRoute({phase:"Taxi-out",motionFlight:f},profile,{}).preferred.length,0);
 const old={...f,groundDeparture:{...f.groundDeparture,taxiRoute:{status:"preferred",edges:["1:2"]}}};
 const reconstructed=selectedTaxiRoute({phase:"Taxi-out",motionFlight:old},profile,ground);
 assert.equal(reconstructed.reference,"unknown");assert.equal(reconstructed.status,"unknown");assert.equal(reconstructed.preferred.length,0);
 const unknown=selectedTaxiRoute({phase:"Taxi-out",motionFlight:old},null,ground);
 assert.equal(unknown.preferred.length,0);
});

test("equal preferred entries distribute by stable flight seed and avoid a busy final connector",()=>{
 const candidate=(n,edges,rank=85,duration=300000)=>({runwayNodeId:n,score:n,fixedRank:rank,corridorRank:0,ground:plan(edges,duration)});
 const a=candidate(10,["1:2","2:3","3:10"]),b=candidate(20,["1:2","2:4","4:20"],85,320000),fallback=candidate(30,["1:2","2:30"],65),long=candidate(40,["1:2","2:40"],85,500000);
 const base={...a,alternatives:[b,fallback,long]};
 const chosen=new Set();for(let i=0;i<100;i++){const x=selectDepartureVariant(base,[],0,"flight:"+i);chosen.add(x.runwayNodeId);assert.equal(x,selectDepartureVariant(base,[],0,"flight:"+i));}
 assert.deepEqual([...chosen].sort(),[10,20]);
 for(let i=0;i<20;i++)assert.equal(selectDepartureVariant(base,[{start:0,end:400000,edges:["3:10"]}],0,"flight:"+i).runwayNodeId,20);
});
