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
 const inventory=stands.map(s=>{const candidates=access.get(s.id)||[],ambiguousName=nameCounts.get(s.ref)>1;return {id:s.id,name:s.ref,kind:s.remote?"non-gate":"gate",sourceCode:s.xpMaxCode||null,effectiveCode:capacities.get(s.id)||null,ambiguousName,status:candidates.length===1&&!ambiguousName&&pack.graph.nodes[candidates[0].networkEndNode]?"diagnostic-handoff":candidates.length?"candidate-unverified":"no-candidate",operational:false};});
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
