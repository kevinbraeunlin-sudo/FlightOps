import {buildNodeTaxiSegment,validateProgrammedSegment} from "./programmedTaxi.js";
import {surfaceEdgeAllowed} from "./airportSurfacePolicy.js";
import {computeMandatoryTaxiSection} from "./taxiRouting.js";
// Simulation-only mandatory taxi policy foundation. No live dispatch integration.
// A pending airport requirement deliberately has no approved routes.
export const XP_MANDATORY_TAXI_POLICIES=Object.freeze([{airport:"MMMX",code:"F",routes:Object.freeze([])}]);
export function stagedMandatoryTaxi(pack, request, modelCode, compute, policies=XP_MANDATORY_TAXI_POLICIES) {
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 if(!["A","B","C","D","E","F"].includes(modelCode))throw Error("Unknown aircraft size");
 const applicable=policies.filter(p=>p.airport===pack.code&&p.code===modelCode);
 if(!applicable.length)return compute(pack,request);
 if(applicable.length!==1)throw Error("Conflicting mandatory taxi policies");
 const rule=applicable[0], matches=rule.routes.filter(x=>x.modelId===request.modelId&&(x.standId===request.standId||x.scope==="section"&&x.standId==null)&&x.runwayId===request.runwayId&&(x.runwayNodeId===request.runwayNodeId||x.scope==="section"&&x.runwayNodeId==null)&&x.runwayEnd===request.runwayEnd&&x.direction===request.direction);
 if(matches.length!==1||matches[0].status!=="verified"||!matches[0].provenance?.trim())throw Error("Mandatory taxi route not verified");
 const record=matches[0],segments=record.segments,section=record.scope==="section";
 if(record.scope!=null&&!section&&record.scope!=="full")throw Error("Invalid mandatory taxi scope");
 const stand=pack.features.find(f=>f.id===request.standId&&f.kind==="parking_position"),runway=pack.features.find(f=>f.id===request.runwayId&&f.kind==="runway");
 if(!stand||!runway||!request.runwayEnd||!runway.ref.split("/").includes(request.runwayEnd)||(!section||record.standId!=null)&&record.standFingerprint!==JSON.stringify([stand.ref,stand.geometry,stand.xpHeading])||record.runwayFingerprint!==JSON.stringify([runway.ref,runway.geometry,runway.nodeIds]))throw Error("Mandatory taxi endpoint fingerprint changed");
 if(!Array.isArray(segments)||!segments.length||segments.length>500||!["arrival","departure"].includes(request.direction))throw Error("Invalid mandatory taxi segments");
 const key=e=>JSON.stringify([e.wayId,e.from,e.to]);
 const wanted=new Set(),nodes=[segments[0].from];
 for(const s of segments){
  const f=pack.features.find(f=>f.id===s.wayId&&["taxiway","taxilane"].includes(f.kind)&&!f.area);
  if(!f||s.fingerprint!==JSON.stringify([f.ref,f.xpSourceNodes,f.xpMaxCode,f.oneway,f.geometry])||nodes.at(-1)!==s.from||nodes.includes(s.to))throw Error("Mandatory taxi segment changed or disconnected");
  const e=pack.graph.edges.find(e=>e.wayId===s.wayId&&(e.from===s.from&&e.to===s.to&&["","no","0","false","yes","1","true"].includes(String(e.oneway||"").toLowerCase())||e.from===s.to&&e.to===s.from&&["","no","0","false","-1"].includes(String(e.oneway||"").toLowerCase())));
  if(!e)throw Error("Mandatory taxi segment not mapped in required direction");
  wanted.add(key(s));nodes.push(s.to);
 }
 if(section){
  const path=computeMandatoryTaxiSection(pack,request,segments);
  const at=path.edges.findIndex(e=>key(e)===key(segments[0]));
  if(at<0||segments.some((e,i)=>!path.edges[at+i]||key(e)!==key(path.edges[at+i])))throw Error("Mandatory taxi section could not be followed exactly");
  return {...path,mandatoryRule:record.id,mandatorySection:{startNode:nodes[0],endNode:nodes.at(-1),firstEdge:at,edgeCount:segments.length}};
 }
 const standNodes=pack.graph.positions.find(p=>p.featureId===request.standId)?.connectedNodeIds||[];
 const arrival=request.direction==="arrival";
 if((arrival?nodes[0]:nodes.at(-1))!==request.runwayNodeId||!standNodes.includes(arrival?nodes.at(-1):nodes[0]))throw Error("Mandatory taxi route does not connect selected endpoints");
 // Constrain the existing router, retaining all caller blocks and aircraft edge/turn checks.
 const ways=new Set(segments.map(s=>s.wayId)),blockedWays=new Set(request.blockedWayIds||[]),blockedEdges=new Set(request.blockedEdges||[]);
 for(const e of pack.graph.edges){
  if(!ways.has(e.wayId))blockedWays.add(e.wayId);
  else for(const [from,to] of [[e.from,e.to],[e.to,e.from]])if(!wanted.has(key({wayId:e.wayId,from,to})))blockedEdges.add(from+":"+to);
 }
 const path=compute(pack,{standId:request.standId,modelId:request.modelId,runwayId:request.runwayId,runwayNodeId:request.runwayNodeId,direction:request.direction,speedKt:request.speedKt,routeMode:"network",wayIds:[],blockedWayIds:[...blockedWays],blockedEdges:[...blockedEdges],blockedNodeIds:request.blockedNodeIds||[]});
 if(!Array.isArray(path?.edges)||path.edges.length!==segments.length||path.edges.some((e,i)=>key(e)!==key(segments[i])))throw Error("Mandatory taxi route could not be followed exactly");
 return {...path,mandatoryRule:record.id};
}

// Explicit node chain authoring: draft only, review is a separate step.
export function draftXpMandatorySection(pack,request,anchors,provenance){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 if(typeof provenance!=="string"||!provenance.trim()||!["arrival","departure"].includes(request.direction)||!request.modelId)throw Error("Missing route review context");
 const runway=pack.features.find(f=>f.id===request.runwayId&&f.kind==="runway");
 if(!runway||!request.runwayEnd||!runway.ref.split("/").includes(request.runwayEnd))throw Error("Select exact runway end");
 const stand=request.standId==null?null:pack.features.find(f=>f.id===request.standId&&f.kind==="parking_position");
 if(request.standId!=null&&!stand)throw Error("Unknown stand");
 const path=buildNodeTaxiSegment(pack,anchors);
 validateProgrammedSegment(path.segment,true);
 // Only fully tapped adjacent chains can become review candidates. Do not
 // promote automatically interpolated connectors to chart-approved edges.
 if(path.nodes.length!==anchors.length||path.nodes.some((n,i)=>n!==anchors[i]))throw Error("Tap every mapped node of the mandatory section");
 const segments=path.segment.map(e=>{
  const f=pack.features.find(f=>f.id===e.wayId&&["taxiway","taxilane"].includes(f.kind));
  if(!f||!surfaceEdgeAllowed(pack,e,request.modelId))throw Error("Mandatory draft exceeds source aircraft restriction");
  return {...e,fingerprint:JSON.stringify([f.ref,f.xpSourceNodes,f.xpMaxCode,f.oneway,f.geometry])};
 });
 return {id:request.id||"draft-"+request.modelId+"-"+request.runwayEnd+"-"+request.direction,modelId:request.modelId,standId:request.standId??null,runwayId:request.runwayId,runwayEnd:request.runwayEnd,runwayNodeId:request.runwayNodeId??null,direction:request.direction,scope:"section",status:"draft",provenance,runwayFingerprint:JSON.stringify([runway.ref,runway.geometry,runway.nodeIds]),...(stand?{standFingerprint:JSON.stringify([stand.ref,stand.geometry,stand.xpHeading])}:{}),segments};
}

// Retain the source-node identity for chart crosswalk review across adapter numbering.
export function xpSourceNodeIndex(pack){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const sourceToNative=new Map(),nativeToSource=new Map();
 for(const f of pack.features){
  if(!f.id.startsWith("xp-edge/"))continue;
  if(f.xpSourceNodes?.length!==2||f.nodeIds?.length!==2)throw Error("Missing XP edge identity");
  for(let i=0;i<2;i++){
   const source=f.xpSourceNodes[i],native=f.nodeIds[i];
   if(!Number.isSafeInteger(source)||source<0||!Number.isSafeInteger(native)||native<=0||!pack.graph.nodes[native]||sourceToNative.has(source)&&sourceToNative.get(source)!==native||nativeToSource.has(native)&&nativeToSource.get(native)!==source)throw Error("Conflicting XP source node identity");
   sourceToNative.set(source,native);nativeToSource.set(native,source);
  }
 }
 return sourceToNative;
}
export function draftXpMandatorySourceSection(pack,request,sourceNodes,provenance){
 const index=xpSourceNodeIndex(pack);
 if(!Array.isArray(sourceNodes)||sourceNodes.some(n=>!index.has(n)))throw Error("Unknown XP source node");
 const draft=draftXpMandatorySection(pack,request,sourceNodes.map(n=>index.get(n)),provenance);
 return {...draft,sourceNodes:[...sourceNodes]};
}
