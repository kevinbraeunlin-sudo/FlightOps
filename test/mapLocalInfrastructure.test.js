import test from "node:test";
import assert from "node:assert/strict";
import {mapInfrastructureView,localMapCandidates,mergeMapAirportFeatures} from "../src/mapLocalInfrastructure.js";
test("Mexico City at z13.3 is eligible for local map infrastructure independently of route network",()=>{
 const view=mapInfrastructureView({lat:19.436,lng:-99.072,zoom:13.3});
 assert.ok(view);assert.equal(view.key,mapInfrastructureView({lat:19.437,lng:-99.071,zoom:15}).key);
 assert.equal(mapInfrastructureView({lat:19.436,lng:-99.072,zoom:11.9}),null);
 const mex={id:4731,lat:19.436,lng:-99.072,scheduled:true},local={id:2,lat:19.419,lng:-99.085,scheduled:false},munich={id:2218,lat:48.35,lng:11.78,scheduled:true};
 assert.deepEqual(localMapCandidates([local,munich,mex,mex],view),[mex,local]);
 assert.equal(localMapCandidates(Array.from({length:20},(_,i)=>({...mex,id:i+100})),view).length,8);
});
test("local display overlays replace only their own airports; no duplicate centerlines",()=>{
 const f=(airportId,id)=>({type:"Feature",properties:{airportId,id},geometry:{type:"LineString",coordinates:[[0,0],[1,1]]}});
 const base={type:"FeatureCollection",features:[f(2218,"a"),f(4731,"old")]},local={type:"FeatureCollection",features:[f(4731,"new"),f(4731,"other")]};
 assert.deepEqual(mergeMapAirportFeatures(base,local).features,[base.features[0],...local.features]);
 assert.equal(mergeMapAirportFeatures(base,{features:[]}),base);
 assert.equal(base.features.length,2);
});
