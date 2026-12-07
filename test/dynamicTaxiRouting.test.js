import test from "node:test";import assert from "node:assert/strict";
import {dynamicTaxiAlternative,taxiDirectionConflicts,opposingTaxiBlocks,validateDirectedTaxiEdges} from "../src/dynamicTaxiRouting.js";
import {taxiRouteInfo,validateTaxiRouteInfo,predictedTaxiTraffic} from "../src/groundTraffic.js";
const g=(directions,durationMs=300000,status="preferred")=>({durationMs,taxiRoute:{status,edges:directions.map(e=>e.split(":").sort((a,b)=>Number(a)-Number(b)).join(":")),directedEdges:directions,preferredWayIds:["way/1"]}});
const peer={start:0,end:300000,edges:["1:2"],directedEdges:["2:1"]};
test("opposite direction blocks entry, same direction stays available, exact time boundaries and legacy unknown",()=>{
 const a=g(["1:2"]);assert.deepEqual(taxiDirectionConflicts(a,[peer],0),["1:2"]);
 assert.deepEqual(taxiDirectionConflicts(a,[{...peer,directedEdges:["1:2"]}],0),[]);
 assert.deepEqual(taxiDirectionConflicts(a,[peer],300000),[]);
 assert.deepEqual(taxiDirectionConflicts(a,[{...peer,directedEdges:undefined}],0),["1:2"]);
 assert.deepEqual([...opposingTaxiBlocks([peer],0,300000)],["1:2"]);
});
test("reroute uses legal alternative and keeps preferred reference, no route means wait",()=>{
 const base=g(["1:2"]),alternate=g(["1:3","3:2"],330000,"automatic");
 const a=dynamicTaxiAlternative(base,[peer],0,blocked=>{assert.deepEqual(blocked,["1:2"]);return alternate;});
 assert.equal(a.taxiRoute.status,"traffic-alternative");assert.deepEqual(a.taxiRoute.directedEdges,alternate.taxiRoute.directedEdges);
 assert.equal(base.taxiRoute.status,"preferred");assert.equal(alternate.taxiRoute.status,"automatic");
 assert.equal(dynamicTaxiAlternative(base,[peer],0,()=>null),null);
 assert.equal(dynamicTaxiAlternative(base,[peer],0,()=>g(["1:2"])),null);
 assert.equal(dynamicTaxiAlternative(base,[peer],0,()=>g(["1:3"],500000)),null);
});
test("alternative rechecked against longer duration, bounded retry and no mutation",()=>{
 const base=g(["1:2"]),late={start:310000,end:500000,edges:["3:4"],directedEdges:["4:3"]};let calls=0;
 const a=dynamicTaxiAlternative(base,[peer,late],0,blocked=>{calls++;return blocked.includes("3:4")?g(["1:5","5:2"],340000):g(["1:3","3:4"],340000);});
 assert.equal(calls,2);assert.deepEqual(a.taxiRoute.directedEdges,["1:5","5:2"]);
 const candidate={ground:g(["1:3"]),fixedRank:10,score:1,runwayNodeId:3};
 const wrapped={ground:base,alternatives:[candidate]};
 assert.equal(dynamicTaxiAlternative(wrapped,[peer],0,()=>assert.fail(),x=>x?.ground).ground.taxiRoute.status,"traffic-alternative");assert.equal(candidate.ground.taxiRoute.status,"preferred");
});
test("directional route metadata survives save and traffic replay, invalid edge rejected",()=>{
 const info=taxiRouteInfo({edges:[{from:2,to:1},{from:1,to:3}]},{rank:1,wayIds:["way/1"]});
 assert.deepEqual(info.directedEdges,["2:1","1:3"]);assert.deepEqual(validateTaxiRouteInfo(info),{taxiRoute:info});
 assert.throws(()=>validateDirectedTaxiEdges(["2:9"],info.edges));
 const flight={aircraftId:1,origin:{id:5},departure:0,groundDeparture:{durationMs:300000,taxiRoute:info}};
 assert.deepEqual(predictedTaxiTraffic([flight],5,2)[0].directedEdges,info.directedEdges);
});
