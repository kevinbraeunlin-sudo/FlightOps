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

import {auditXpTaxiNetwork} from "../src/xplaneTaxiNetworkAudit.js";
test("MMMX systematic A320 network audit across stands and both runways",()=>{
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const source=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);
 const p=stageXpInfrastructure(source,{id:42,icao:"MMMX",lat:19.436,lng:-99.072,type:"large_airport"},1);
 const runways=p.features.filter(f=>f.id.startsWith("xp-runway/"));
 assert.equal(runways.length,2);
 const before=JSON.stringify(p.graph.positions);
 const summary={stands:p.counts.parking_position,handoffs:0,arrival:{ok:0,failed:0},departure:{ok:0,failed:0}};
 const failures=[];
 for(const a of p.xpStandAccess){
  if(!a.networkEndNode)continue;summary.handoffs++;
  for(const runway of runways){
   const audit=auditXpTaxiNetwork(p,{standId:a.standId,modelId:"a320-200",runwayId:runway.id});
   assert.equal(audit.operational,false);
   for(const result of audit.paths){
    assert.equal(result.operational,false);
    summary[result.direction][result.path?"ok":"failed"]++;
    if(!result.path)failures.push({airport:p.code,modelId:"a320-200",standId:a.standId,standName:a.sourceName,handoffNode:a.networkEndNode,handoffSourceNode:source.nodes[a.networkEndNode-1]?.id??null,runwayId:runway.id,runway:runway.ref,runwayNode:result.runwayNodeId,runwaySourceNode:source.nodes[result.runwayNodeId-1]?.id??null,direction:result.direction,error:result.error});
   }
  }
 }
 console.log("MMMX network audit",JSON.stringify(summary));
 assert.equal(failures.length,summary.arrival.failed+summary.departure.failed);
 for(const failure of failures)console.log("XP network audit failure",JSON.stringify(failure));
 assert.ok(summary.handoffs>0);
 assert.ok(summary.arrival.ok>0&&summary.departure.ok>0);
 assert.equal(JSON.stringify(p.graph.positions),before);
});
