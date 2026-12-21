import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {distance} from "./runwayPlanning.js";
import {aircraftCode,CODE_LIMITS} from "./standCodes.js";
import {getAircraft} from "./aircraft.js";
import {surfaceEdgeAllowed,surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
// Isolated network diagnostic. A handoff is not a verified parking connection.
export function auditXpTaxiNetwork(pack,{standId,modelId,runwayId}){
 if(pack.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const access=pack.xpStandAccess.find(a=>a.standId===standId);
 const node=access?.networkEndNode;
 if(!node||!pack.graph.nodes[node]||modelId!=="a320-200")return {status:"unverified-handoff",operational:false,paths:[]};
 const data={...pack,graph:{...pack.graph,positions:pack.graph.positions.map(p=>p.featureId===standId?{...p,connectedNodeIds:[node]}:p)}};
 const paths=[];
 for(const runwayNodeId of runwayConnections(data,runwayId))for(const direction of ["departure","arrival"]){
  try{const path=computeTaxiRoute(data,{standId,modelId,runwayId,runwayNodeId,direction,routeMode:"network",wayIds:[],speedKt:22.5});paths.push({direction,runwayNodeId,path,scope:"network-only",operational:false});}
  catch(e){paths.push({direction,runwayNodeId,error:String(e.message),operational:false});}
 }
 return {status:"diagnostic",operational:false,paths};
}

// Complete stand inventory and model-specific directed topology only. No operational clearance.
export function auditXpAirportInventory(pack,modelIds){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const stands=pack.features.filter(f=>f.kind==="parking_position"),runways=pack.features.filter(f=>f.kind==="runway"&&f.id.startsWith("xp-runway/")),taxi=pack.graph.edges.filter(e=>["taxiway","taxilane"].includes(e.kind));
 const nameCounts=new Map(),capacities=new Map((pack.standCapacities||[]).map(c=>[c.featureId,c.code])),access=new Map();
 for(const s of stands)nameCounts.set(s.ref,(nameCounts.get(s.ref)||0)+1);
 for(const a of pack.xpStandAccess||[]){if(!access.has(a.standId))access.set(a.standId,[]);access.get(a.standId).push(a);}
 const inventory=stands.map(s=>{const candidates=access.get(s.id)||[],ambiguousName=nameCounts.get(s.ref)>1;return {id:s.id,name:s.ref,kind:s.remote?"non-gate":"gate",sourceCode:s.xpSourceMaxCode??s.xpMaxCode??null,effectiveCode:capacities.get(s.id)||null,ambiguousName,status:candidates.length===1&&!ambiguousName&&pack.graph.nodes[candidates[0].networkEndNode]?"diagnostic-handoff":candidates.length?"candidate-unverified":"no-candidate",operational:false};});
 const count=(arr,key)=>arr.reduce((out,x)=>(out[x[key]??"unknown"]=(out[x[key]??"unknown"]||0)+1,out),{});
 const models=modelIds.map(modelId=>{
  const code=aircraftCode(getAircraft(modelId)?.wingspanM);
  if(!code)throw Error("Unknown model category "+modelId);
  const allowed=taxi.filter(e=>surfaceEdgeAllowed(pack,e,modelId)),adj=new Map(),incoming=new Map();
  function add(a,b){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);if(!incoming.has(b))incoming.set(b,[]);incoming.get(b).push(a);}
  for(const e of allowed){const dir=String(e.oneway||"").toLowerCase();if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;if(dir!=="-1")add(e.from,e.to);if(!["yes","1","true"].includes(dir))add(e.to,e.from);}
  const connections=runways.map(r=>{const all=runwayConnections(pack,r.id),permittedEnds=r.ref.split("/").filter(end=>surfaceRunwayAllowed(pack,end,modelId));return {runway:r.ref,permittedEnds,total:all.length,arrival:all.filter(n=>adj.has(n)).length,departure:all.filter(n=>incoming.has(n)).length,eligibleNodes:permittedEnds.length?all.filter(n=>adj.has(n)&&incoming.has(n)):[]};});
  const eligibleNodes=[...new Set(connections.flatMap(c=>c.eligibleNodes))],targets=new Set(eligibleNodes);
  const reach=n=>{const q=[n],seen=new Set(q);for(let i=0;i<q.length;i++)for(const next of adj.get(q[i])||[])if(!seen.has(next)){seen.add(next);q.push(next);}return [...targets].filter(x=>seen.has(x)).length;};
  const counts=eligibleNodes.map(reach),compatible=inventory.filter(s=>Object.hasOwn(CODE_LIMITS,s.effectiveCode)&&CODE_LIMITS[s.effectiveCode]>=CODE_LIMITS[code]);
  const chart=pack.xpHeavyChart,chartStands=chart?.models.includes(modelId)?chart.stands.filter(s=>s.status==="matched"&&s.modelIds.includes(modelId)):null;
  return {modelId,code,...(chartStands?{chartApprovedStands:chartStands.map(s=>s.label),chartMatchedCount:chartStands.length,chartRouteStatus:chart.routeStatus}:{}),compatibleTaxiEdges:allowed.length,compatibleStands:compatible.length,compatibleGates:compatible.filter(s=>s.kind==="gate").length,standHandoffs:compatible.filter(s=>s.status==="diagnostic-handoff").length,eligibleRunwayConnections:eligibleNodes.length,mutuallyReachable:counts.length>0&&counts.every(c=>c===eligibleNodes.length),connections,operational:false};
 });
 return {airport:pack.code,total:inventory.length,byKind:count(inventory,"kind"),bySourceCode:count(inventory,"sourceCode"),byEffectiveCode:count(inventory,"effectiveCode"),byStatus:count(inventory,"status"),gatesByStatus:count(inventory.filter(s=>s.kind==="gate"),"status"),ambiguousNames:inventory.filter(s=>s.ambiguousName).length,holdingCandidates:(pack.xpHoldingCandidates||[]).length,verifiedHoldingPoints:(pack.xpHoldingCandidates||[]).filter(s=>s.verified).length,operationalStands:0,inventory,models};
}

// Native rounded motion, sampled along the staged network; not swept-clearance or live ATC.
export function auditXpGroundMotion(pack,path,modelId,direction){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 if(!["arrival","departure"].includes(direction)||!Array.isArray(path?.nodes)||path.nodes.length<2||new Set(path.nodes).size!==path.nodes.length||!Array.isArray(path.edges)||path.edges.length!==path.nodes.length-1)throw Error("Invalid motion audit path");
 const points=path.nodes.map(id=>{const p=pack.graph.nodes[id];if(!p)throw Error("Missing mapped motion node");return {lat:p.lat,lng:p.lon};});
 for(const [i,e] of path.edges.entries()){
  if(e.from!==path.nodes[i]||e.to!==path.nodes[i+1]||!surfaceEdgeAllowed(pack,e,modelId))throw Error("Motion path edge mismatch or restriction");
  const source=pack.graph.edges.find(x=>x.wayId===e.wayId&&["taxiway","taxilane"].includes(x.kind)&&(x.from===e.from&&x.to===e.to&&["","no","0","false","yes","1","true"].includes(String(x.oneway||"").toLowerCase())||x.from===e.to&&x.to===e.from&&["","no","0","false","-1"].includes(String(x.oneway||"").toLowerCase())));
  if(!source)throw Error("Motion path directed edge missing");
 }
 const plan=buildSmoothGroundPlan(points,22.5,modelId,direction==="arrival","forward",1,1);
 const first=smoothGroundPosition(plan,0),last=smoothGroundPosition(plan,plan.durationMs+1);
 if(distance(first,points[0])*1852>.1||distance(last,points.at(-1))*1852>.1||last.groundSpeedKt>.1)throw Error("Motion endpoints or final stop mismatch");
 let samples=0;for(let t=0;t<=plan.durationMs;t+=1000){const p=smoothGroundPosition(plan,t);if(![p.lat,p.lng,p.heading,p.groundSpeedKt].every(Number.isFinite)||p.groundSpeedKt<0||p.groundSpeedKt>25.01)throw Error("Invalid motion sample");samples++;}
 return {status:"motion-sampled",distanceM:plan.distanceM,durationMs:plan.durationMs,samples,operational:false};
}
export function auditXpAirportMotion(pack,modelIds){
 const inventory=auditXpAirportInventory(pack,modelIds),runways=pack.features.filter(f=>f.kind==="runway"&&f.id.startsWith("xp-runway/")),access=new Map((pack.xpStandAccess||[]).map(a=>[a.standId,a.networkEndNode]));
 const cases=[],blocked=[];
 for(const model of inventory.models){
  const chartAllowed=model.chartApprovedStands?new Set(model.chartApprovedStands):null;
  for(const s of inventory.inventory){
   const chartEntry=pack.xpHeavyChart?.stands.find(c=>c.standId===s.id&&c.status==="matched"),eligible=chartAllowed?chartEntry&&chartAllowed.has(chartEntry.label):Object.hasOwn(CODE_LIMITS,s.effectiveCode)&&CODE_LIMITS[s.effectiveCode]>=CODE_LIMITS[model.code];
   if(!eligible)continue;
   if(s.status!=="diagnostic-handoff"){blocked.push({modelId:model.modelId,standId:s.id,reason:s.status});continue;}
   if(model.chartRouteStatus){blocked.push({modelId:model.modelId,standId:s.id,reason:"mandatory-chart-dispatch-audit-pending"});continue;}
   // A320 handoffs are screened only for A320, so heavier model runs
   // remain topology/motion diagnostics from that node, not gate access.
   const node=access.get(s.id),data={...pack,graph:{...pack.graph,positions:pack.graph.positions.map(p=>p.featureId===s.id?{...p,connectedNodeIds:[node]}:p)}};
   for(const runway of runways){
    const connections=model.connections.find(c=>c.runway===runway.ref);
    for(const runwayNodeId of connections?.eligibleNodes||[])for(const direction of ["arrival","departure"]){
     const key={modelId:model.modelId,standId:s.id,runway:runway.ref,runwayNodeId,direction};
     try{const path=computeTaxiRoute(data,{standId:s.id,modelId:model.modelId,runwayId:runway.id,runwayNodeId,direction,speedKt:22.5,routeMode:"network",wayIds:[]});const motion=auditXpGroundMotion(data,path,model.modelId,direction);cases.push({...key,status:"passed",...motion});}
     catch(e){cases.push({...key,status:"failed",reason:String(e.message),operational:false});}
    }
   }
  }
 }
 const failures=cases.filter(x=>x.status==="failed"),summary=modelIds.map(modelId=>({modelId,passed:cases.filter(c=>c.modelId===modelId&&c.status==="motion-sampled").length,failed:failures.filter(c=>c.modelId===modelId).length,blockedStands:blocked.filter(c=>c.modelId===modelId).length}));
 return {airport:pack.code,operational:false,productionReady:false,totalStands:inventory.total,summary,failures,blocked};
}

// Exact name crosswalk only: a match is not a chart approval.
export function auditXpNamedTaxiways(pack,names,modelId){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 return names.map(name=>{
  const features=pack.features.filter(f=>["taxiway","taxilane"].includes(f.kind)&&String(f.ref).trim().toUpperCase()===name.toUpperCase());
  const edges=features.map(f=>({wayId:f.id,sourceNodes:f.xpSourceNodes,nodes:f.nodeIds,maxCode:f.xpMaxCode,compatible:surfaceEdgeAllowed(pack,{wayId:f.id,from:f.nodeIds[0],to:f.nodeIds[1]},modelId)}));
  return {name,edges,matched:edges.length,compatible:edges.filter(e=>e.compatible).length,status:!edges.length?"missing-exact-name":edges.some(e=>e.compatible)?"candidate-review":"no-compatible-edge",operational:false};
 });
}

// Complete actionable stand evidence; inferred paths never promote a stand to operational.
export function auditXpStandEvidence(pack){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const stands=pack.features.filter(f=>f.kind==="parking_position"),source=new Map();
 for(const e of pack.xpStandEvidence||[]){if(source.has(e.standId))throw Error("Duplicate stand evidence");source.set(e.standId,e);}
 const rows=stands.map(s=>{
  const e=source.get(s.id);
  if(e&&e.sourceName!==s.ref)throw Error("Stand evidence mismatch");
  const mark=e?.markingCandidate;
  const status=e?.diagnosticHandoff?"diagnostic-handoff":e?.pushbackCandidate?"pushback-only":mark?"marking-candidate":e?.markingNearby?"near-marking-no-connection":e?"no-near-marking":"not-screened";
  const required=[];
  if(!e?.diagnosticHandoff)required.push("departure-access");
  required.push("arrival-access","aircraft-envelope","controller-validation");
  if(pack.xpHeavyChart?.stands.some(x=>x.standId===s.id&&x.status==="matched"))required.push("mandatory-chart-route","model-specific-gate-procedure");
  return {standId:s.id,name:s.ref,kind:e?.sourceKind??(s.remote?"non-gate":"gate"),sourceCode:s.xpSourceMaxCode??s.xpMaxCode,effectiveCode:s.xpMaxCode,status,nearestMarkingM:e?.nearestMarkingM??null,nearestCompatibleTaxiM:e?.nearestCompatibleTaxiM??null,markingCandidate:mark?{taxiway:mark.taxiway,lengthM:mark.lengthM,sourceEdgeNodes:mark.sourceEdgeNodes,networkEndNode:mark.networkEndNode,nativeEndNode:mark.nativeEndNode}:null,required,operational:false};
 });
 const byStatus=rows.reduce((o,e)=>(o[e.status]=(o[e.status]||0)+1,o),{});
 return {airport:pack.code,total:rows.length,screened:rows.filter(r=>r.status!=="not-screened").length,byStatus,markingCandidates:rows.filter(r=>r.markingCandidate).length,productionReady:false,rows};
}
