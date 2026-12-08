import test from "node:test";
import assert from "node:assert/strict";
import manifest from "../src/reference-data/EDDF-lead-ins.json" with {type:"json"};
import {repairStandConnections,expandDirectedEdges,expandUndirectedEdges,expandProgrammedEdges} from "../src/standConnectionRepairs.js";
import {standCatalog} from "../src/gatePlanning.js";
const rule=manifest.rows.find(r=>r.ref==="A54"),end=rule.endpoint,stop=rule.stop;
const vx=stop.lon-end.lon,vy=stop.lat-end.lat,join={lat:end.lat-vy*.07,lon:end.lon-vx*.07};
const a={lat:join.lat-vx*.3,lon:join.lon+vy*.3},b={lat:join.lat+vx*.3,lon:join.lon-vy*.3};
// A precise straight synthetic fixture using the same reviewed stand ID and fingerprints.
const data={icao:"EDDF",features:[{id:rule.featureId,kind:"parking_position",ref:rule.ref,geometry:[end,stop],nodeIds:[5,6],area:false},{id:rule.wayId,kind:"taxiway",ref:"N8 ORANGE",geometry:[a,b],nodeIds:[rule.from,rule.to],area:false}],graph:{nodes:{[rule.from]:a,[rule.to]:b},edges:[{from:rule.from,to:rule.to,wayId:rule.wayId,kind:"taxiway",oneway:"yes",lengthM:50}],positions:[{featureId:rule.featureId,connectedNodeIds:[]}]}};
test("airport scoped repair preserves raw geometry, stable split and direction",()=>{
 const patched=repairStandConnections(data);
 assert.equal(patched.graph.edges.length,2);
 assert.ok(patched.graph.edges.every(e=>e.oneway==="yes"&&e.wayId===rule.wayId));
 assert.deepEqual(patched.graph.positions[0].connectedNodeIds,[rule.joinNode]);
 assert.equal(data.graph.edges.length,1);assert.deepEqual(data.graph.positions[0].connectedNodeIds,[]);
 assert.equal(repairStandConnections(patched),patched);
 assert.equal(repairStandConnections(data,"EDDM"),data);
 const stand=standCatalog(patched,"EDDF").find(s=>s.id===rule.featureId);
 assert.ok(stand?.position);assert.equal(stand.standCode,"F");
 assert.deepEqual(stand.position,{lat:stop.lat,lng:stop.lon});
 const edges=expandDirectedEdges([rule.from+":"+rule.to],patched);
 assert.deepEqual(edges,[rule.from+":"+rule.joinNode,rule.joinNode+":"+rule.to]);
 assert.equal(expandUndirectedEdges([rule.from+":"+rule.to],patched).length,2);
 assert.equal(expandProgrammedEdges([{from:rule.from,to:rule.to,wayId:rule.wayId}],patched).length,2);
});
test("changed stand fingerprints and mismatched taxiway are not guessed",()=>{
 const changed={...data,features:data.features.map(f=>f.id===rule.featureId?{...f,geometry:[{...end,lat:end.lat+.001},stop]}:f)};
 assert.equal(repairStandConnections(changed).graph.edges.length,1);
 const mismatch={...data,graph:{...data.graph,edges:data.graph.edges.map(e=>({...e,wayId:"way/1"}))}};
 assert.equal(repairStandConnections(mismatch).graph.edges.length,1);
});

test("revision 2 airport cache upgrades without replacing committed repaired geometry",()=>{
 const patched=repairStandConnections(data);
 const old={...patched,standConnectionRevision:2};
 const upgraded=repairStandConnections(old);
 assert.equal(upgraded.standConnectionRevision,3);
 assert.deepEqual(upgraded.graph.edges,old.graph.edges);
 assert.deepEqual(upgraded.graph.edgeAliases,old.graph.edgeAliases);
 assert.deepEqual(upgraded.features,old.features);
 assert.equal(repairStandConnections(upgraded),upgraded);
});
test("specific cargo lead-in extends the named taxiway without altering stand stop",()=>{
 const r=manifest.rows.find(r=>r.ref==="F232");
 assert.ok(r&&r.maxGapM>15&&r.maxGapM<=28);
 const {endpoint:e,stop:s}=r,vx=s.lon-e.lon,vy=s.lat-e.lat;
 const join={lat:e.lat-vy*.07,lon:e.lon-vx*.07},a={lat:join.lat-vx*.3,lon:join.lon+vy*.3},b={lat:join.lat+vx*.3,lon:join.lon-vy*.3};
 const feature={id:r.featureId,kind:"parking_position",ref:r.ref,geometry:r.end==="first"?[e,s]:[s,e],nodeIds:[5,6],area:false};
 const fixture={icao:"EDDF",features:[feature,{id:r.wayId,kind:"taxiway",ref:"N north",geometry:[a,b],nodeIds:[r.from,r.to],area:false}],graph:{nodes:{[r.from]:a,[r.to]:b},edges:[{from:r.from,to:r.to,wayId:r.wayId,kind:"taxiway",oneway:"yes",lengthM:50}],positions:[{featureId:r.featureId,connectedNodeIds:[]}]}};
 const repaired=repairStandConnections(fixture);
 assert.equal(repaired.graph.positions[0].connectedNodeIds.length,1);
 const parked=standCatalog(repaired,"EDDF").find(x=>x.id===r.featureId);
 assert.deepEqual(parked.position,{lat:s.lat,lng:s.lon});
 assert.ok(repaired.graph.edges.every(e=>e.oneway==="yes"));
});
