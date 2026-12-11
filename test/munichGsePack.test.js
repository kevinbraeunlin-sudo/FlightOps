import test from "node:test";
import assert from "node:assert/strict";
import {normalizeMunichGsePack,fetchMunichGsePack} from "../src/munichGsePack.js";
const raw={schema:1,code:"EDDM",license:"ODbL-1.0",generatedAt:"2026-12-11T00:00:00Z",gseElements:[{type:"way",id:2,nodes:[3,4],geometry:[{lat:48.35,lon:11.78},{lat:48.35,lon:11.781}],tags:{highway:"service",airside:"yes"}}]};
test("Munich sidecar preserves source hints but is not approved",()=>{
 const p=normalizeMunichGsePack(raw);assert.equal(p.gse.roads[0].airside,"yes");assert.equal(p.gse.reviewRequired,true);assert.equal(p.gse.graph.edges.length,1);
 for(const edit of [{code:"EDDF"},{schema:2},{license:"unknown"},{gseElements:null},{generatedAt:"invalid"}])assert.throws(()=>normalizeMunichGsePack({...raw,...edit}));
});
test("fetch sidecar has explicit not-published state and validates payload",async()=>{
 await assert.rejects(fetchMunichGsePack(async()=>new Response("",{status:404})),/not been published/);
 const p=await fetchMunichGsePack(async()=>new Response(JSON.stringify(raw)));assert.equal(p.gse.roads.length,1);
});
