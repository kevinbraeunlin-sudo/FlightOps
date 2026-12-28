// Read-only evidence from actual completed native player movements.
// No new path is synthesized. The archived path records directed node pairs,
// not unique way IDs: require at least one permitted matching mapped edge.
import assert from "node:assert/strict";
import fs from "node:fs";
import {AIRPORT_ADMISSION_REGISTRY} from "../src/airportAdmissionRegistry.js";
export function verifyActualTaxiPaths(backup,dir){
 const rt=backup.state.poeOperations;
 assert.equal(rt.scenario.nativeSourceMode,"admitted-native-v1");
 const candidates=new Map();
 for(const entry of AIRPORT_ADMISSION_REGISTRY.airports){
  const c=JSON.parse(fs.readFileSync(dir+"/"+entry.icao+".json","utf8"));
  assert.equal(c.airportId,entry.airportId);assert.equal(c.sourceSha,entry.sourceSha);
  assert.equal(c.pack.source,"x-plane-apt.dat");
  candidates.set(entry.airportId,{entry,pack:c.pack,features:new Map(c.pack.features.map(f=>[f.id,f]))});
 }
 let directedEdges=0;const flights=[];
 for(const r of Object.values(rt.lifecycle.records)){
  if(r.actual?.IN==null)continue;
  const item=candidates.get(r.destinationId),t=r.groundPreview?.taxiIn;
  assert.ok(item&&t,"Completed native arrival lacks mapped taxi evidence");
  const {entry,pack,features}=item;
  const modelId=r.groundPreview.modelId;assert.ok(["777-300er","787-9"].includes(modelId));
  assert.ok(entry.combinations.some(c=>c.direction==="arrival"&&c.modelId===modelId&&c.standId===t.stand.id&&c.runwayEnd===t.runwayEnd));
  assert.ok(Number.isSafeInteger(t.releaseNodeId)&&t.route?.directedEdges?.length);
  let prev=t.releaseNodeId;const seen=new Set([prev]);
  for(const key of t.route.directedEdges){
   assert.match(key,/^\d+:\d+$/);const [from,to]=key.split(":").map(Number);
   assert.equal(from,prev,"Disconnected actual taxi path");assert.ok(!seen.has(to),"Loop in actual taxi path");
   assert.ok(pack.graph.nodes[from]&&pack.graph.nodes[to]);
   const allowed=pack.graph.edges.some(e=>{
    if(!["taxiway","taxilane"].includes(e.kind)||!["E","F"].includes(features.get(e.wayId)?.xpMaxCode))return false;
    const one=String(e.oneway||"").toLowerCase();
    if(!["","no","0","false","yes","1","true","-1"].includes(one))return false;
    return e.from===from&&e.to===to&&one!=="-1"||e.from===to&&e.to===from&&!["yes","1","true"].includes(one);
   });
   assert.ok(allowed,"No eligible directed Code E/F taxiway edge "+entry.icao+" "+key);
   prev=to;seen.add(to);directedEdges++;
  }
  assert.equal(prev,t.stand.nodeId,"Actual taxi route does not terminate at admitted stand");
  flights.push({routeId:r.routeId,scheduled:r.scheduled,airport:entry.icao,stand:t.stand.id,edges:t.route.directedEdges.length});
 }
 assert.ok(flights.length>0);
 return {flights:flights.length,directedEdges,detail:flights};
}
