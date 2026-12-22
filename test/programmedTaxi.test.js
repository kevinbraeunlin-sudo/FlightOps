import test from "node:test";import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normalizeInfrastructure} from "../src/airportInfrastructure.js";
import {computeTaxiSegment,computeTaxiRoute,extendProgrammedTaxiToRunway,effectiveProgrammedSegment} from "../src/taxiRouting.js";
import {validateProgrammedSegment} from "../src/programmedTaxi.js";
import {validateOperatingRule,operatingTaxiOptions} from "../src/airportOperatingProfiles.js";
import {taxiRouteInfo,selectedTaxiRoute,validateTaxiRouteInfo} from "../src/groundTraffic.js";
const f=(id,nodeIds,kind="taxiway")=>({id:"way/"+id,kind,nodeIds,area:false});
const e=(from,to,wayId,lengthM,oneway="")=>({from,to,wayId:"way/"+wayId,lengthM,kind:"taxiway",oneway});
const data={features:[f(1,[1,2]),f(2,[2,3]),f(3,[3,4]),f(4,[2,5,3]),f(5,[6,1]),f(6,[4,7]),f(7,[7,8],"runway"),{id:"node/6",kind:"parking_position",nodeIds:[6]}],graph:{nodes:Object.fromEntries(Array.from({length:8},(_,i)=>[i+1,{lat:48,lon:10+(i+1)*.001}])),edges:[e(1,2,1,100),e(2,3,2,20),e(3,4,3,100),e(2,5,4,100),e(5,3,4,100),e(6,1,5,100),e(4,7,6,100)],positions:[{featureId:"node/6",connectedNodeIds:[6]}]}};
const req={direction:"departure",standId:"node/6",runwayId:"way/7",runwayNodeId:7,speedKt:22.5,wayIds:[]};
test("preview chooses shortest continuous directed route between two ways; via adjusts exact geometry",()=>{
 const a=computeTaxiSegment(data,{fromWayId:"way/1",toWayId:"way/3",fromNodeId:1,toNodeId:4});
 assert.deepEqual(a.nodes,[1,2,3,4]);
 const b=computeTaxiSegment(data,{fromWayId:"way/1",toWayId:"way/3",viaWayId:"way/4",fromNodeId:1,toNodeId:4});
 assert.deepEqual(b.nodes,[1,2,5,3,4]);
 assert.deepEqual(computeTaxiRoute(data,{...req,programmedSegment:b.segment}).nodes,[6,1,2,5,3,4,7]);
 assert.deepEqual(computeTaxiRoute(data,req).nodes,[6,1,2,3,4,7]);
 assert.throws(()=>computeTaxiRoute(data,{...req,programmedSegment:b.segment,blockedEdges:["2:5"]}));
 assert.throws(()=>validateProgrammedSegment([b.segment[0],b.segment.at(-1)]));
 assert.throws(()=>computeTaxiSegment({...data,graph:{...data.graph,edges:data.graph.edges.map(x=>({...x,oneway:"yes"}))}},{fromWayId:"way/3",toWayId:"way/1",fromNodeId:4,toNodeId:1}));
});
test("operating profile persists segment and overlay preserves exact reference, not whole taxiways",()=>{
 const seg=computeTaxiSegment(data,{fromWayId:"way/1",toWayId:"way/3",fromNodeId:1,toNodeId:4});
 const rule=validateOperatingRule({name:"Exact",flow:"09",direction:"departure",runwayEnd:"09",programmedSegment:seg.segment});
 assert.deepEqual(validateOperatingRule(JSON.parse(JSON.stringify(rule))),rule);
 const profile={airportPreferences:[{airportId:1,operatingRules:[rule]}]};
 // Historical fixture geometry remains testable, but current dispatch must not activate legacy OSM preferences.
 assert.deepEqual(operatingTaxiOptions(profile,1,"departure",{ident:"09",operatingFlow:"09"},"node/6"),[]);
 const option={rank:65,wayIds:[],programmedSegment:rule.programmedSegment};
 const path=computeTaxiRoute(data,{...req,programmedSegment:option.programmedSegment}),info=taxiRouteInfo(path,option,option,data);
 assert.equal(info.status,"preferred");assert.equal(info.preferredPoints.length,4);assert.deepEqual(validateTaxiRouteInfo(info),{taxiRoute:info});
 const display=selectedTaxiRoute({phase:"Taxi-out",motionFlight:{origin:{id:1},groundDeparture:{points:info.preferredPoints,durationMs:60000,taxiRoute:info}}});
 assert.equal(display.preferred.length,1);assert.deepEqual(display.preferred[0].points,info.preferredPoints);
 const fallback=taxiRouteInfo(computeTaxiRoute(data,req),{rank:0,wayIds:[]},option,data);
 assert.equal(fallback.status,"fallback");assert.deepEqual(fallback.preferredPoints,info.preferredPoints);
});

test("multiple saved exact variants stay in one profile, are independently usable and preserve chosen overlay",()=>{
 const a=computeTaxiSegment(data,{fromWayId:"way/1",toWayId:"way/3",fromNodeId:1,toNodeId:4});
 const b=computeTaxiSegment(data,{fromWayId:"way/1",toWayId:"way/3",viaWayId:"way/4",fromNodeId:1,toNodeId:4});
 const rule=validateOperatingRule({name:"Variants",flow:"09",direction:"departure",runwayEnd:"09",programmedSegments:[a.segment,b.segment]});
 assert.deepEqual(validateOperatingRule(JSON.parse(JSON.stringify(rule))),rule);
 assert.throws(()=>validateOperatingRule({...rule,programmedSegments:[a.segment,a.segment]}));
 assert.throws(()=>validateOperatingRule({...rule,programmedSegment:a.segment}));
 assert.throws(()=>validateOperatingRule({...rule,wayIds:["way/1"]}));
 const profile={airportPreferences:[{airportId:1,operatingRules:[rule]}]};
 assert.deepEqual(operatingTaxiOptions(profile,1,"departure",{ident:"09",operatingFlow:"09"},"node/6"),[]);
 const options=rule.programmedSegments.map(programmedSegment=>({rank:65,wayIds:[],programmedSegment}));
 assert.equal(options.length,2);assert.equal(options[0].rank,options[1].rank);
 assert.throws(()=>computeTaxiRoute(data,{...req,programmedSegment:options[0].programmedSegment,blockedEdges:["2:3"]}));
 const path=computeTaxiRoute(data,{...req,programmedSegment:options[1].programmedSegment,blockedEdges:["2:3"]});
 assert.deepEqual(path.nodes,[6,1,2,5,3,4,7]);
 const info=taxiRouteInfo(path,options[1],options[0],data);
 assert.equal(info.status,"preferred");assert.equal(info.preferredPoints.length,5);
});

test("runway-side connector uses every mapped edge through split same-name ways, not just its first edge",()=>{
 const d={...data,features:data.features.map(x=>x.id==="way/7"?{...x,ref:"09/27"}:x.id==="way/3"||x.id==="way/6"?{...x,ref:"B3"}:x)};
 const options={fromWayId:"way/1",toWayId:"way/3",fromNodeId:1,toNodeId:4,direction:"departure",runwayEnd:"09"};
 const exact=computeTaxiSegment(d,options);
 assert.deepEqual(exact.nodes,[1,2,3,4,7]);assert.equal(exact.runwayConnected,true);
 const saved=validateOperatingRule({name:"Complete",flow:"09",direction:"departure",runwayEnd:"09",programmedSegments:[exact.segment]});
 const restored=validateOperatingRule(JSON.parse(JSON.stringify(saved)));
 assert.deepEqual(restored.programmedSegments[0],exact.segment);
 assert.deepEqual(computeTaxiRoute(d,{...req,programmedSegment:restored.programmedSegments[0]}).nodes,[6,1,2,3,4,7]);
 const old=computeTaxiSegment(d,{fromWayId:"way/1",toWayId:"way/3",fromNodeId:1,toNodeId:4});
 assert.deepEqual(extendProgrammedTaxiToRunway(d,old.segment,options),exact.segment);
 assert.deepEqual(extendProgrammedTaxiToRunway(d,exact.segment,options),exact.segment);
 const rev=computeTaxiSegment(d,{fromWayId:"way/3",toWayId:"way/1",toNodeId:1,direction:"arrival",runwayEnd:"27"});
 assert.deepEqual(rev.nodes,[7,4,3,2,1]);
 const oldRev=computeTaxiSegment(d,{fromWayId:"way/3",toWayId:"way/1",fromNodeId:4,toNodeId:1});
 assert.deepEqual(extendProgrammedTaxiToRunway(d,oldRev.segment,{direction:"arrival",runwayEnd:"27"}),rev.segment);
 const oneWay={...d,graph:{...d.graph,edges:d.graph.edges.map(x=>x.wayId==="way/6"?{...x,oneway:"-1"}:x)}};
 assert.throws(()=>computeTaxiSegment(oneWay,options));
 assert.equal(extendProgrammedTaxiToRunway(oneWay,old.segment,options),null);
 assert.equal(extendProgrammedTaxiToRunway(d,old.segment,{...options,runwayEnd:"18"}),null);
});

test("EDDM N3/N4 to A1/A2/A3 legacy variants complete the real connector without rerouting via another entry",()=>{
 const raw=JSON.parse(readFileSync(new URL("./fixtures/eddm-north-a1-a3.json",import.meta.url),"utf8"));
 const d=normalizeInfrastructure(raw,{id:1,lat:48.3538,lng:11.7861,type:"large_airport"},0);
 const ends=[["way/3688339",1736760010],["way/20227357",213964269],["way/126388061",213958374]];
 for(const fromWayId of ["way/4447254","way/4447253"])for(const [toWayId,runwayNodeId] of ends){
  const from=d.features.find(f=>f.id===fromWayId),to=d.features.find(f=>f.id===toWayId),fromNodeId=from.nodeIds[0],toNodeId=to.nodeIds[1];
  const old=computeTaxiSegment(d,{fromWayId,toWayId,fromNodeId,toNodeId}).segment;
  const before=JSON.stringify(old);
  const completed=effectiveProgrammedSegment(d,old,{direction:"departure",runwayEnd:"08L"});
  assert.ok(completed.length>old.length);
  assert.deepEqual(completed.slice(0,old.length),old);
  assert.equal(completed.at(-1).to,runwayNodeId);
  assert.equal(completed.at(-1).wayId,toWayId);
  assert.equal(JSON.stringify(old),before);
  // Synthetic stand at the existing collector node solely to exercise the exact route solver.
  const standId="node/"+fromNodeId,source={...d,features:[...d.features,{id:standId,kind:"parking_position",nodeIds:[fromNodeId]}],graph:{...d.graph,positions:[{featureId:standId,connectedNodeIds:[fromNodeId]}]}};
  const request={direction:"departure",standId,runwayId:"way/161719294",runwayEnd:"08L",runwayNodeId,speedKt:22.5,programmedSegment:old,blockedNodeIds:d.features.find(f=>f.id==="way/161719294").nodeIds.filter(n=>n!==runwayNodeId)};
  const route=computeTaxiRoute(source,request);
  assert.equal(route.nodes.at(-1),runwayNodeId);
  assert.deepEqual(route.effectiveProgrammedSegment,completed);
  assert.equal(route.edges.at(-1).wayId,toWayId);
  const option={rank:65,programmedSegment:old,wayIds:[]};
  const info=taxiRouteInfo(route,option,option,d);
  assert.equal(info.status,"preferred");
  assert.deepEqual(info.preferredPoints.at(-1),{lat:d.graph.nodes[runwayNodeId].lat,lng:d.graph.nodes[runwayNodeId].lon});
  assert.throws(()=>computeTaxiRoute(source,{...request,blockedEdges:[completed.at(-1).from+":"+runwayNodeId]}));
 }
});

test("ordered taxi nodes are hard constraints with no automatic fallback",()=>{
 const route=computeTaxiRoute(data,{...req,waypointNodeIds:[2,5,3]});
 assert.deepEqual(route.nodes,[6,1,2,5,3,4,7]);assert.deepEqual(route.waypointNodeIds,[2,5,3]);
 assert.throws(()=>computeTaxiRoute(data,{...req,waypointNodeIds:[2,5,3],blockedNodeIds:[5]}));
 assert.throws(()=>computeTaxiRoute(data,{...req,waypointNodeIds:[2,5,2]}));
 assert.throws(()=>computeTaxiRoute(data,{...req,waypointNodeIds:[999]}));
 assert.throws(()=>computeTaxiRoute(data,{...req,waypointNodeIds:[2],wayIds:["way/1"]}));
});
