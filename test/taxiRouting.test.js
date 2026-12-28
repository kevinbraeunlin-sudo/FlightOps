import test from "node:test";
import assert from "node:assert/strict";
import {computeTaxiRoute,preferredTaxiwayCorridor,runwayConnections,taxiMinutes,computePreferredTaxiRoute,selectTaxiwayNetwork,taxiPreferenceOptions} from "../src/taxiRouting.js";
import {sharedAirportPreferences,attachSharedAirportPreferences,migrateAirportLibrary,mergeAirportLibraries,airportPreference,changeAirportPreference,validateAirportPreferences,taxiPreferenceKey,effectiveStandPolicy,isPreferredStand} from "../src/airportPreferences.js";
const nodes=Object.fromEntries([1,2,3,4,5,6].map(id=>[id,{lat:48,lon:11+id*.001}]));
const e=(from,to,lengthM,wayId,kind="taxiway",oneway="")=>({from,to,lengthM,wayId,kind,oneway});
const data={features:[{id:"way/1",kind:"runway",nodeIds:[1,6],area:false},{id:"way/2",kind:"taxiway",nodeIds:[1,2],area:false},{id:"way/3",kind:"taxiway",nodeIds:[2,3],area:false},{id:"way/4",kind:"taxilane",nodeIds:[3,4],area:false},{id:"way/5",kind:"taxiway",nodeIds:[1,5,4],area:false},{id:"node/4",kind:"parking_position",nodeIds:[4]},{id:"node/5",kind:"gate",nodeIds:[5]}],graph:{nodes,edges:[e(1,6,1,"way/1","runway"),e(1,2,300,"way/2","taxiway","yes"),e(2,3,600,"way/3"),e(3,4,300,"way/4","taxilane"),e(1,5,1000,"way/5"),e(5,4,1000,"way/5")],positions:[{featureId:"node/4",connectedNodeIds:[4]},{featureId:"node/5",connectedNodeIds:[5]}]}};
const r={direction:"arrival",modelId:"a350-900",standId:"node/4",runwayId:"way/1",runwayNodeId:1,runwayEnd:"26R",wayIds:[],speedKt:22.5};
test("mapped runway connections only, shortest actual path, correct moving time",()=>{assert.equal(runwayConnections(data,"way/1").join(","),"1");const p=computeTaxiRoute(data,r);assert.equal(p.nodes.join(","),"1,2,3,4");assert.equal(p.distanceM,1200);assert.equal(p.minutes,taxiMinutes(1200,22.5));assert.ok(taxiMinutes(1200,20)>taxiMinutes(1200,25));});
test("departure respects one-way and never uses runway edges",()=>{const p=computeTaxiRoute(data,{...r,direction:"departure"});assert.equal(p.nodes.join(","),"4,5,1");assert.equal(p.distanceM,2000);assert.throws(()=>computeTaxiRoute(data,{...r,runwayNodeId:6}));assert.throws(()=>computeTaxiRoute(data,{...r,direction:"departure",wayIds:["way/2"]}));});
test("preferred taxiways constrain route in travel order, disconnected positions and passenger gates rejected",()=>{assert.equal(computeTaxiRoute(data,{...r,wayIds:["way/5"]}).distanceM,2000);assert.equal(computeTaxiRoute(data,{...r,wayIds:["way/2","way/3"]}).distanceM,1200);assert.throws(()=>computeTaxiRoute(data,{...r,wayIds:["way/3","way/2"]}));assert.throws(()=>computeTaxiRoute(data,{...r,standId:"node/5"}));assert.throws(()=>computeTaxiRoute({...data,graph:{...data.graph,positions:[]}},r));});
test("stand and route preferences persist by airport, no financial charge or duplicate key",()=>{let p={balance:100,fleet:[{modelId:"a350-900"}]};p=changeAirportPreference(p,{type:"togglePreferredStand",airportId:1,featureId:"node/4",label:"B26"});p=changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route:r});p=changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route:{...r,speedKt:25}});assert.equal(p.balance,100);assert.equal(airportPreference(p,1).stands[0].label,"B26");assert.equal(airportPreference(p,1).taxiRoutes.length,1);assert.equal(airportPreference(p,1).taxiRoutes[0].speedKt,25);assert.equal(airportPreference(p,2).stands.length,0);assert.equal(validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences)),p.fleet).length,1);assert.throws(()=>changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route:{...r,modelId:"fa-18e"}}));p=changeAirportPreference(p,{type:"removeTaxiPreference",airportId:1,key:taxiPreferenceKey(r),confirmed:true});assert.equal(airportPreference(p,1).taxiRoutes.length,0);});

test("homebase defaults to all stands, exclusions and overrides survive serialization",()=>{
 let p={homebase:{id:1},fleet:[]};
 assert.equal(effectiveStandPolicy(p,1),"all");assert.equal(effectiveStandPolicy(p,2),"manual");
 assert.ok(isPreferredStand(p,1,"node/4"));
 p=changeAirportPreference(p,{type:"toggleStandExclusion",airportId:1,featureId:"node/4"});
 assert.equal(isPreferredStand(p,1,"node/4"),false);
 assert.ok(isPreferredStand(p,1,"node/6"));
 p=changeAirportPreference(p,{type:"setStandPolicy",airportId:1,policy:"manual"});
 assert.equal(effectiveStandPolicy(p,1),"manual");assert.equal(isPreferredStand(p,1,"node/6"),false);
 p=changeAirportPreference(p,{type:"setStandPolicy",airportId:2,policy:"all"});
 p={...p,airportPreferences:validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences)),[])};
 assert.ok(isPreferredStand(p,2,"node/6"));assert.equal(effectiveStandPolicy(p,1),"manual");
});
test("partial arrival validates final taxiway and handoff, saves without a stand",()=>{
 const partial={...r,routeMode:"partial",standId:"",wayIds:["way/2","way/3"],handoffWayId:"way/3",handoffNodeId:3};
 const path=computeTaxiRoute(data,partial);assert.deepEqual(path.nodes,[1,2,3]);assert.equal(path.distanceM,900);
 assert.throws(()=>computeTaxiRoute(data,{...partial,handoffNodeId:4}));
 assert.throws(()=>computeTaxiRoute(data,{...partial,direction:"departure"}));
 let p=changeAirportPreference({fleet:[{modelId:"a350-900"}]},{type:"saveTaxiPreference",airportId:1,route:partial});
 p=changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route:r});
 assert.equal(airportPreference(p,1).taxiRoutes.length,2);
 assert.equal(airportPreference(p,1).taxiRoutes[0].handoffNodeId,3);
 assert.throws(()=>changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route:{...partial,wayIds:["way/2"]}}));
});

test("branching taxiway network is a soft preference, not an ordered list",()=>{
 const generic={...r,routeMode:"network",standId:"",runwayId:"",runwayEnd:"",runwayNodeId:null,wayIds:["way/5"]};
 const specific={...generic,runwayId:"way/1",runwayEnd:"26R",wayIds:["way/2","way/3","way/4","way/5"]};
 let p=changeAirportPreference({fleet:[{modelId:"a350-900"}]},{type:"saveTaxiPreference",airportId:1,route:generic});
 p=changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route:specific});
 const profiles=airportPreference(p,1).taxiRoutes;
 assert.equal(profiles.length,2);
 assert.deepEqual(selectTaxiwayNetwork(profiles,r).wayIds,specific.wayIds);
 assert.deepEqual(computePreferredTaxiRoute(data,profiles,r).nodes,[1,2,3,4]);
 assert.deepEqual(computePreferredTaxiRoute(data,profiles,{...r,blockedWayIds:["way/2"]}).nodes,[1,5,4]);
 assert.deepEqual(computePreferredTaxiRoute(data,profiles,{...r,runwayEnd:"08L"}).nodes,[1,5,4]);
 // The historical toy graph places node 5 east of node 4 and therefore
 // requires a 180-degree reversal on departure. Keep that safety rejection,
 // and use a non-reversing physical branch for the positive network case.
 assert.throws(()=>computePreferredTaxiRoute(data,[],{...r,direction:"departure"}),/No connected taxi route/);
 const nonReversing={...data,graph:{...data.graph,nodes:{...data.graph.nodes,5:{lat:48.0008,lon:11.0025}}}};
 assert.deepEqual(computePreferredTaxiRoute(nonReversing,[],{...r,direction:"departure"}).nodes,[4,5,1]);
 assert.equal(profiles[0].runwayNodeId,null);
});

test("flight and type specific saved taxi profiles remain readable but inactive for automatic routing",()=>{
 const base={...r,direction:"arrival",modelId:null,wayIds:["way/5"]},typed={...base,modelId:"a350-900",wayIds:["way/2"]},specific={...typed,routeId:44,wayIds:["way/3"]};
 const list=[base,typed,specific];
 const automatic=[{mode:"network",wayIds:[],speedKt:22.5,rank:0}];
 const network=list.map(x=>({...x,routeMode:"network"}));
 for(const req of [{...r,routeId:44},{...r,routeId:45},{...r,routeId:44,modelId:"a318-100"}])assert.deepEqual(taxiPreferenceOptions(network,req),automatic);
 // Explicit inspection of legacy stored network profiles still resolves scope correctly.
 assert.deepEqual(selectTaxiwayNetwork(network,{...r,routeId:44}).wayIds,["way/3"]);
 assert.deepEqual(selectTaxiwayNetwork(network,{...r,routeId:45}).wayIds,["way/2"]);
 assert.deepEqual(selectTaxiwayNetwork(network,{...r,routeId:44,modelId:"a318-100"}).wayIds,["way/5"]);
 let p={fleet:[{modelId:"a350-900"}],routes:[{id:44,origin:{id:2},destination:{id:1},modelIds:["a350-900"]}]};
 for(const route of list)p=changeAirportPreference(p,{type:"saveTaxiPreference",airportId:1,route});
 const saved=validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences)),p.fleet);
 assert.equal(saved[0].taxiRoutes.length,3);assert.equal(saved[0].taxiRoutes.at(-1).routeId,44);
 assert.throws(()=>changeAirportPreference(p,{type:"saveTaxiPreference",airportId:2,route:specific}));
});
test("gate group persists named stand IDs without modifying airport defaults",()=>{
 const p=changeAirportPreference({fleet:[]},{type:"saveGateProfile",airportId:1,group:{name:" Schengen ",standIds:["node/4","way/5"]}});
 assert.deepEqual(airportPreference(p,1).gateProfiles,[{name:"Schengen",standIds:["node/4","way/5"]}]);
 assert.equal(airportPreference(p,1).stands.length,0);
 assert.deepEqual(validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences)),[]),p.airportPreferences);
 assert.throws(()=>changeAirportPreference({...p,routes:[{origin:{id:2},destination:{id:1},arrivalGateProfile:"Schengen"}]},{type:"removeGateProfile",airportId:1,name:"Schengen",confirmed:true}));
});

test("shared airport settings preserve reusable profiles and isolate flight-specific taxi IDs",()=>{
 const record={airportId:1,stands:[{featureId:"node/4",label:"B26"}],taxiRoutes:[r,{...r,routeId:44}],gateProfiles:[{name:"Schengen",standIds:["node/4"]}]};
 const state=migrateAirportLibrary({airlineProfile:{airportPreferences:[record]}});
 assert.deepEqual(state.airportLibrary,[{...record,taxiRoutes:[r]}]);
 assert.deepEqual(state.airlineProfile.airportPreferences,[record]);
 assert.deepEqual(attachSharedAirportPreferences({fleet:[],routes:[{id:44}]},state.airportLibrary).airportPreferences,state.airportLibrary);
 assert.deepEqual(sharedAirportPreferences([{airportId:2,stands:[],taxiRoutes:[{...r,routeId:44}]}]),[]);
 assert.deepEqual(migrateAirportLibrary({...state,airportLibrary:[]}).airlineProfile.airportPreferences,[{airportId:1,stands:[],taxiRoutes:[{...r,routeId:44}]}]);
});
test("backup library merge keeps local airport edits and adds previously unknown airports",()=>{
 const local=[{airportId:1,stands:[],taxiRoutes:[r]}],backup=[{airportId:1,stands:[],taxiRoutes:[]},{airportId:2,stands:[],taxiRoutes:[r]}];
 assert.deepEqual(mergeAirportLibraries(local,backup),[local[0],backup[1]]);
});

test("preferred S to L2 stays on connected named S segments instead of a shorter N shortcut",()=>{
 const f=(id,ref,nodeIds)=>({id,ref,nodeIds,kind:"taxiway",area:false});
 const d={features:[{id:"way/1",kind:"runway",nodeIds:[1,9]},f("way/2","S",[1,2]),f("way/3","S",[2,3,4]),f("way/4","L2",[4,5]),f("way/5","N",[2,6,4]),f("way/6","S",[7,8]),{id:"node/5",kind:"parking_position",nodeIds:[5]}],graph:{nodes:Object.fromEntries(Array.from({length:9},(_,i)=>[i+1,{lat:48,lon:10+(i+1)*.001}])),edges:[e(1,9,1000,"way/1","runway"),e(1,2,100,"way/2"),e(2,3,500,"way/3"),e(3,4,500,"way/3"),e(4,5,100,"way/4"),e(2,6,50,"way/5"),e(6,4,50,"way/5"),e(7,8,50,"way/6")],positions:[{featureId:"node/5",connectedNodeIds:[5]}]}};
 const req={...r,standId:"node/5",wayIds:["way/2","way/4"]};
 assert.deepEqual([...preferredTaxiwayCorridor(d,req.wayIds)].sort(),["way/2","way/3","way/4"]);
 const path=computeTaxiRoute(d,req);
 assert.deepEqual(path.nodes,[1,2,3,4,5]);assert.equal(path.corridorPreserved,true);
 const reverse=computeTaxiRoute(d,{...req,direction:"departure",wayIds:[...req.wayIds].reverse()});
 assert.deepEqual(reverse.nodes,[5,4,3,2,1]);
 const fallback=computeTaxiRoute(d,{...req,blockedWayIds:["way/3"]});
 assert.deepEqual(fallback.nodes,[1,2,6,4,5]);assert.equal(fallback.corridorPreserved,false);
 assert.deepEqual(computeTaxiRoute(d,{...req,wayIds:[]}).nodes,[1,2,6,4,5]);
});

test("runway-side preferred taxiway must reach the runway, not be checked off after one edge",()=>{
 const f=(id,ref,nodeIds)=>({id,ref,nodeIds,kind:"taxiway",area:false});
 // A1 is split into OSM ways; a short unselected connector branches from
 // its middle to an alternative runway entry. No inferred geometry.
 const d={features:[{id:"way/1",kind:"runway",nodeIds:[1,6]},f("way/2","A1",[4,3]),f("way/3","A1",[3,2,1]),f("way/4","X",[3,6]),f("way/5","A",[5,4]),{id:"node/5",kind:"parking_position",nodeIds:[5]}],graph:{nodes:Object.fromEntries(Array.from({length:6},(_,i)=>[i+1,{lat:48,lon:10+(i+1)*.001}])),edges:[e(1,6,1000,"way/1","runway"),e(5,4,50,"way/5"),e(4,3,100,"way/2"),e(3,2,1000,"way/3"),e(2,1,1000,"way/3"),e(3,6,50,"way/4")],positions:[{featureId:"node/5",connectedNodeIds:[5]}]}};
 const req={...r,direction:"departure",standId:"node/5",wayIds:["way/5","way/2"]};
 const preferred=computeTaxiRoute(d,req),shortcut=computeTaxiRoute(d,{...req,runwayNodeId:6});
 assert.deepEqual(preferred.nodes,[5,4,3,2,1]);assert.equal(preferred.corridorPreserved,true);
 assert.deepEqual(shortcut.nodes,[5,4,3,6]);assert.equal(shortcut.corridorPreserved,false);
 const single=computeTaxiRoute(d,{...req,wayIds:["way/2"],runwayNodeId:6});
 assert.equal(single.corridorPreserved,false);
 const inbound=computeTaxiRoute(d,{...req,direction:"arrival",wayIds:["way/2","way/5"]});
 assert.deepEqual(inbound.nodes,[1,2,3,4,5]);assert.equal(inbound.corridorPreserved,true);
 const inboundShortcut=computeTaxiRoute(d,{...req,direction:"arrival",wayIds:["way/2","way/5"],runwayNodeId:6});
 assert.deepEqual(inboundShortcut.nodes,[6,3,4,5]);assert.equal(inboundShortcut.corridorPreserved,false);
});
test("no unnecessary runway-side constraint when selected taxiway ends on apron",()=>{
 const path=computeTaxiRoute(data,{...r,wayIds:["way/3"]});
 assert.deepEqual(path.nodes,[1,2,3,4]);assert.notEqual(path.corridorPreserved,false);
});

test("operating profile follows a branching preferred network instead of visiting parallel alternatives or taking a cross-connector",()=>{
 const f=(id,ref,nodeIds)=>({id,ref,nodeIds,kind:"taxiway",area:false});
 // Stand 8 connects to N at 7. A1 and A2 are alternative runway entries.
 // The unselected cross-connector X is much shorter than the selected curve.
 const d={features:[{id:"way/1",kind:"runway",nodeIds:[1,2]},f("way/2","N",[7,6,5]),f("way/3","A1",[5,4,1]),f("way/4","A2",[6,3,2]),f("way/5","X",[6,4]),f("way/6","APRON",[8,7]),{id:"node/8",kind:"parking_position",nodeIds:[8]}],graph:{nodes:Object.fromEntries(Array.from({length:8},(_,i)=>[i+1,{lat:48,lon:10+(i+1)*.001}])),edges:[e(1,2,1000,"way/1","runway"),e(8,7,50,"way/6"),e(7,6,100,"way/2"),e(6,5,500,"way/2"),e(5,4,500,"way/3"),e(4,1,100,"way/3"),e(6,3,200,"way/4"),e(3,2,200,"way/4"),e(6,4,10,"way/5")],positions:[{featureId:"node/8",connectedNodeIds:[8]}]}};
 const req={...r,direction:"departure",standId:"node/8",wayIds:["way/2","way/3","way/4"],operatingNetwork:["way/2","way/3","way/4"],blockedNodeIds:[2]};
 const path=computeTaxiRoute(d,req);assert.deepEqual(path.nodes,[8,7,6,5,4,1]);assert.equal(path.corridorPreserved,true);
 assert.deepEqual(computeTaxiRoute(d,{...req,operatingNetwork:[...req.operatingNetwork].reverse()}).nodes,path.nodes);
 const other=computeTaxiRoute(d,{...req,runwayNodeId:2,blockedNodeIds:[1]});assert.deepEqual(other.nodes,[8,7,6,3,2]);assert.equal(other.corridorPreserved,true);
 const arr=computeTaxiRoute(d,{...req,direction:"arrival",wayIds:[...req.wayIds].reverse()});assert.deepEqual(arr.nodes,[1,4,5,6,7,8]);assert.equal(arr.corridorPreserved,true);
 const blocked=computeTaxiRoute(d,{...req,wayIds:["way/2","way/3"],blockedEdges:["6:5","5:6"]});assert.deepEqual(blocked.nodes,[8,7,6,4,1]);assert.equal(blocked.corridorPreserved,false);
});

test("smart taxi search distinguishes incoming parallel edges whose lengths change the next turn cost",()=>{
 // Narrow graph-cost invariant, not evidence about an actual airport.
 // With the same directed endpoints, the longer incoming edge permits a
 // larger corner radius and lower overall estimated traversal cost.
 const graph={nodes:{1:{lat:48,lon:11},2:{lat:48,lon:11.0001},3:{lat:48.001,lon:11.0001},6:{lat:48.002,lon:11.0001}},positions:[{featureId:"node/1",connectedNodeIds:[1]}],edges:[e(1,2,5,"way/2","taxiway","yes"),e(1,2,50,"way/3","taxiway","yes"),e(2,3,100,"way/4","taxiway","yes")]};
 const pack={features:[{id:"node/1",kind:"parking_position",nodeIds:[1]},{id:"way/1",kind:"runway",nodeIds:[3,6],area:false},{id:"way/2",kind:"taxiway",nodeIds:[1,2],area:false},{id:"way/3",kind:"taxiway",nodeIds:[1,2],area:false},{id:"way/4",kind:"taxiway",nodeIds:[2,3],area:false}],graph};
 const req={direction:"departure",modelId:"a320-200",standId:"node/1",runwayId:"way/1",runwayNodeId:3,routeMode:"network",wayIds:[],speedKt:22.5};
 const short=computeTaxiRoute(pack,{...req,blockedWayIds:["way/3"]}),long=computeTaxiRoute(pack,{...req,blockedWayIds:["way/2"]});
 assert.ok(long.routingCost<short.routingCost,"fixture must distinguish incoming turn cost");
 const chosen=computeTaxiRoute(pack,req);
 assert.deepEqual(chosen.nodes,[1,2,3]);assert.equal(chosen.edges[0].wayId,"way/3");assert.equal(chosen.routingCost,long.routingCost);
 // Existing directed-edge and way restrictions must remain authoritative.
 assert.equal(computeTaxiRoute(pack,{...req,blockedWayIds:["way/3"]}).edges[0].wayId,"way/2");
 assert.throws(()=>computeTaxiRoute(pack,{...req,blockedEdges:["1:2"]}),/No connected taxi route/);
});
