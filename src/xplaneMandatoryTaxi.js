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
