import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseAirport} from "../src/xplanePreview.js";
import {stageXpInfrastructure} from "../src/xplaneInfrastructureAdapter.js";
test("MMMX staging preserves graph directions and never invents stand links",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const before=JSON.stringify(source),p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1);
 assert.equal(p.eligibleForProduction,false);assert.equal(p.graph.edges.length,source.edges.length);assert.equal(p.counts.parking_position,205);assert.equal(p.xpRunways.length,source.runways.length);
 assert.ok(p.graph.positions.every(s=>!s.connectedNodeIds.length));assert.equal(JSON.stringify(source),before);
 for(const [i,e] of source.edges.entries()){const f=p.features[i];assert.equal(f.oneway,e.oneway?"yes":"no");assert.equal(f.xpMaxCode,e.maxCode);assert.deepEqual(f.xpZones,e.zones);}
 assert.throws(()=>stageXpInfrastructure(source,{id:42,icao:"EDDM",lat:48,lng:11}));
});
