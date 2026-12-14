import test from "node:test";
import assert from "node:assert/strict";
import {infrastructureBounds,infrastructureQuery,normalizeInfrastructure,buildGroundGraph,cacheStatus,evictionKeys,projectedPoint,distanceMeters,MAX_CACHE,CACHE_AGE,airportGroundMapFit,clampGroundMapZoom} from "../src/airportInfrastructure.js";
const a={id:1,lat:50,lng:8,type:"large_airport"},p=(lat,lon)=>({lat,lon}),t=1700000000000;
const w=(id,kind,nodes,geometry,extra={})=>({type:"way",id,tags:{aeroway:kind,ref:"A",...extra},nodes,geometry});
const raw={elements:[w(1,"taxiway",[1,2],[p(50,8),p(50,8.01)]),w(2,"runway",[2,3],[p(50,8.01),p(50.01,8.01)]),w(3,"taxilane",[4,5],[p(50.005,8),p(50.005,8.02)]),{type:"node",id:2,lat:50,lon:8.01,tags:{aeroway:"parking_position",ref:"1"}},{type:"node",id:9,lat:50,lon:8.01,tags:{aeroway:"gate",ref:"1"}}]};
test("bounded one-request query with allowed aeroway tags",()=>{const q=infrastructureQuery(a);assert.ok(!q.includes("around:"));const [b]=infrastructureBounds(a);assert.ok(b[0]<50&&b[2]>50&&b[1]<8&&b[3]>8);assert.ok(q.includes("parking_position"));assert.ok(q.includes("out body geom"));assert.throws(()=>infrastructureQuery({...a,lat:100}));});
test("gate and stand objects are distinct and only real shared node IDs connect",()=>{const d=normalizeInfrastructure(raw,a,t);assert.equal(d.counts.gate,1);assert.equal(d.counts.parking_position,1);assert.equal(d.graph.edges.length,3);assert.equal(d.graph.components,2);assert.equal(d.graph.positions.find(x=>x.featureId==="node/2").connectedNodeIds.length,1);assert.equal(d.graph.positions.find(x=>x.featureId==="node/9").connectedNodeIds.length,0);});
test("area runways and incomplete node lists are not routing centerlines",()=>{const d=normalizeInfrastructure({elements:[w(4,"runway",[1,2,3,1],[p(50,8),p(50,8.01),p(50.01,8),p(50,8)],{area:"yes"}),w(5,"taxiway",[],[p(50,8),p(50.01,8)])]},a,t);assert.equal(d.features.length,2);assert.equal(d.graph.edges.length,0);});
test("partial response is rejected; empty successful response is represented",()=>{assert.throws(()=>normalizeInfrastructure({elements:[],remark:"timeout"},a,t));assert.equal(normalizeInfrastructure({elements:[]},a,t).features.length,0);});
test("duplicates and invalid geometry are ignored",()=>{const d=normalizeInfrastructure({elements:[raw.elements[0],raw.elements[0],w(8,"taxiway",[1,2],[p(99,8),p(50,8)])]},a,t);assert.equal(d.features.length,1);});
test("cache is keyed to airport and coordinates, stale snapshots remain distinguishable",()=>{const d=normalizeInfrastructure(raw,a,t);assert.equal(cacheStatus(d,a,t),"fresh");assert.equal(cacheStatus(d,a,t+CACHE_AGE+1),"stale");assert.equal(cacheStatus(d,{...a,id:2},t),"missing");assert.equal(cacheStatus(d,{...a,lng:9},t),"missing");});
test("cache retains only most recent other airports",()=>{const records=Array.from({length:MAX_CACHE+2},(_,i)=>({airportId:i+1,fetchedAt:i}));assert.equal(evictionKeys(records,MAX_CACHE+2).length,2);assert.ok(evictionKeys(records,MAX_CACHE+2).includes(1));});
test("projection handles antimeridian and metric distances",()=>{assert.ok(Math.abs(projectedPoint(p(0,-179.9),{lat:0,lng:179.9})[0]-22264)<1);assert.ok(distanceMeters(p(0,0),p(0,.01))>1100);});

test("bounding boxes split at the antimeridian",()=>{const boxes=infrastructureBounds({...a,lng:179.99});assert.equal(boxes.length,2);assert.equal(boxes[0][3],180);assert.equal(boxes[1][1],-180);});

test("network airports are protected from the ordinary cache eviction limit",()=>{const records=Array.from({length:20},(_,i)=>({airportId:i+1,fetchedAt:i}));const removed=evictionKeys(records,20,[1,2,3]);assert.ok(!removed.includes(1)&&!removed.includes(2)&&!removed.includes(3));assert.equal(removed.length,5);});
test("exact tag selectors replace regex scan and allow longer server processing",()=>{const q=infrastructureQuery(a);assert.ok(q.includes('[timeout:60]'));assert.ok(q.includes('way["aeroway"="taxiway"]'));assert.ok(!q.includes('~'));});

 test("ground map fits main runway and nearby terminals without distant aeroways",()=>{
 const shapes=[{kind:"runway",pts:[[-1500,800],[1500,-800]]},{kind:"terminal",pts:[[-1300,1000],[-900,1200]]},{kind:"gate",pts:[[9000,9000]]},{kind:"hangar",pts:[[-8000,-7000]]}];
 const before=JSON.stringify(shapes),fit=airportGroundMapFit(shapes,1.5);
 assert.equal(fit.x,0);assert.equal(fit.y,200);assert.equal(fit.size,2440);
 assert.equal(JSON.stringify(shapes),before);
 const portrait=airportGroundMapFit(shapes,.5);assert.equal(portrait.size,7320);
 assert.equal(clampGroundMapZoom(1000),256);assert.equal(clampGroundMapZoom(.001),.125);
 assert.ok(Number.isFinite(airportGroundMapFit([],1.5).size));
 assert.ok(airportGroundMapFit([{kind:"taxiway",pts:[[100,100],[500,500]]}],1).size>=400);
});
