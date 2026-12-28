import {expandProgrammedEdges} from "./standConnectionRepairs.js";
import {validateProgrammedSegment,programmedSegmentNodes} from "./programmedTaxi.js";
import {smartTaxiProfile,smartTaxiEdgeCost,estimatedTaxiSeconds} from "./smartTaxiCost.js";
import {surfaceEdgeAllowed,surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
// Simulation-only routes on shared OSM nodes. Never infer geometric links.
export const DEFAULT_TAXI_SPEED=22.5;
export function taxiMinutes(distanceM,speedKt=DEFAULT_TAXI_SPEED){
 if(!Number.isFinite(distanceM)||distanceM<0||!Number.isFinite(speedKt)||speedKt<20||speedKt>25)throw Error("Invalid taxi distance or speed");
 return distanceM/1852/speedKt*60;
}
const isTaxi=e=>["taxiway","taxilane"].includes(e.kind)&&Number.isSafeInteger(e.from)&&Number.isSafeInteger(e.to)&&e.from!==e.to&&Number.isFinite(e.lengthM)&&e.lengthM>0;
const permitted=e=>["","no","0","false","yes","1","true","-1"].includes(String(e.oneway||"").toLowerCase());
const connectionCache=new WeakMap();
export function runwayConnections(data,runwayId){
 // The loaded graph and feature array are immutable; stand-specific graph wrappers share them.
 let byFeatures=connectionCache.get(data.graph.edges);if(!byFeatures){byFeatures=new WeakMap();connectionCache.set(data.graph.edges,byFeatures);}
 let byRunway=byFeatures.get(data.features);if(!byRunway){byRunway=new Map();byFeatures.set(data.features,byRunway);}
 if(byRunway.has(runwayId))return [...byRunway.get(runwayId)];
 const result=calculateRunwayConnections(data,runwayId);byRunway.set(runwayId,result);return [...result];
}
function calculateRunwayConnections(data,runwayId){
 const runway=data.features.find(f=>f.id===runwayId&&f.kind==="runway"&&!f.area);
 if(!runway)return [];
 const runwayNodes=new Set(runway.nodeIds),connected=new Set();
 for(const e of data.graph.edges)if(isTaxi(e)&&permitted(e)){if(runwayNodes.has(e.from))connected.add(e.from);if(runwayNodes.has(e.to))connected.add(e.to);}
 return runway.nodeIds.filter((n,i,a)=>connected.has(n)&&a.indexOf(n)===i);
}
const adjacencyCache=new WeakMap();
function adjacency(data){
 let byNodes=adjacencyCache.get(data.graph.edges);if(!byNodes){byNodes=new WeakMap();adjacencyCache.set(data.graph.edges,byNodes);}
 if(byNodes.has(data.graph.nodes))return byNodes.get(data.graph.nodes);
 const result=buildAdjacency(data);byNodes.set(data.graph.nodes,result);return result;
}
function buildAdjacency(data){
 const adj=new Map();
 function add(from,to,e){if(!adj.has(from))adj.set(from,[]);adj.get(from).push({from,to,lengthM:e.lengthM,wayId:e.wayId});}
 for(const e of data.graph.edges){if(!isTaxi(e)||!permitted(e)||!data.graph.nodes[e.from]||!data.graph.nodes[e.to])continue;
 const dir=String(e.oneway||"").toLowerCase();
 if(dir!=="-1")add(e.from,e.to,e);
 if(!["yes","1","true"].includes(dir))add(e.to,e.from,e);
 }return adj;
}
function heapPush(h,item){let i=h.length;h.push(item);while(i>0){const p=(i-1)>>1;if(h[p].cost<=item.cost)break;h[i]=h[p];i=p;}h[i]=item;}
function heapPop(h){const first=h[0],last=h.pop();if(h.length){let i=0;while(i*2+1<h.length){let c=i*2+1;if(c+1<h.length&&h[c+1].cost<h[c].cost)c++;if(h[c].cost>=last.cost)break;h[i]=h[c];i=c;}h[i]=last;}return first;}
// OSM often splits a named taxiway into many ways at intersections.
const corridorCache=new WeakMap();
export function preferredTaxiwayCorridor(data,ids){
 let cache=corridorCache.get(data.features);if(!cache){cache=new Map();corridorCache.set(data.features,cache);}
 const key=JSON.stringify(ids);if(cache.has(key))return new Set(cache.get(key));
 const features=data.features.filter(f=>["taxiway","taxilane"].includes(f.kind)&&!f.area);
 const byId=new Map(features.map(f=>[f.id,f])),byNode=new Map();
 const ref=f=>String(f?.ref||"").trim().toUpperCase();
 for(const f of features)if(ref(f))for(const n of f.nodeIds||[]){if(!byNode.has(n))byNode.set(n,[]);byNode.get(n).push(f);}
 const result=new Set(ids),queue=ids.map(id=>byId.get(id)).filter(Boolean);
 for(let i=0;i<queue.length;i++){const f=queue[i];if(!ref(f))continue;for(const n of f.nodeIds||[])for(const other of byNode.get(n)||[]){if(ref(other)!==ref(f)||result.has(other.id))continue;result.add(other.id);queue.push(other);}}
 cache.set(key,[...result]);if(cache.size>128)cache.delete(cache.keys().next().value);
 return result;
}
export function computeTaxiRoute(data,route){
 if(route.waypointNodeIds!=null){
  if(route.programmedSegment?.length||route.operatingNetwork?.length||route.wayIds?.length||route.routeMode==="partial")throw Error("Choose either ordered nodes or taxiway/segment preferences");
  return solveTaxiRoute(data,{...route,routeMode:"waypoints",wayIds:[]},false);
 }
 if(route.programmedSegment?.length){
  // Old saved variants can stop at the first edge of the runway-side taxiway.
  // Complete that mapped corridor before dispatch, without modifying saved data.
  const effective=effectiveProgrammedSegment(data,expandProgrammedEdges(route.programmedSegment,data),route);
  if(!effective)throw Error("Programmed runway connection cannot be completed.");
  return {...solveTaxiRoute(data,{...route,programmedSegment:effective,routeMode:"programmed",wayIds:[]},false),corridorPreserved:true,effectiveProgrammedSegment:effective};
 }
 const ids=route.wayIds||[],ordered=route.routeMode!=="network"&&ids.length>1;
 // Airport operating profiles describe a branching corridor, not an ordered
 // tour of every highlighted OSM way (A1/A2/A3, N1/N2 etc. are alternatives).
 // First find a continuous path in that network, allowing stand-side access.
 if(route.operatingNetwork?.length){
  try{return {...solveTaxiRoute(data,{...route,routeMode:"corridor",wayIds:route.operatingNetwork},false),corridorPreserved:true};}catch{}
  // Retain legacy ordered routing only as an explicitly relaxed fallback.
  const path=computeTaxiRoute(data,{...route,operatingNetwork:null});
  return {...path,corridorPreserved:false};
 }
 // If the runway-side selected taxiway actually connects to the selected runway,
 // keep following its connected named corridor right up to (or from) the runway.
 // A single traversed edge is not sufficient. Stand-side connectors remain free.
 const runwaySide=route.direction==="departure"?ids.at(-1):ids[0];
 let runwayCorridor=null;
 if(route.routeMode!=="network"&&runwaySide){
  const corridor=preferredTaxiwayCorridor(data,[runwaySide]);
  const runwayNodes=new Set(data.features.find(f=>f.id===route.runwayId&&f.kind==="runway")?.nodeIds||[]);
  if(data.features.some(f=>corridor.has(f.id)&&f.nodeIds?.some(n=>runwayNodes.has(n))))runwayCorridor=corridor;
 }
 // Only after a faithful mapped path fails may we relax the preference. Mark
 // the deviation explicitly; caller ranks faithful paths across all entry nodes.
 if(runwayCorridor){try{return {...solveTaxiRoute(data,route,true,runwayCorridor),corridorPreserved:true};}catch{}}
 if(ordered){try{return {...solveTaxiRoute(data,route,true),corridorPreserved:!runwayCorridor};}catch{}}
 const path=solveTaxiRoute(data,route,false);
 return ordered||runwayCorridor?{...path,corridorPreserved:false}:path;
}
export function computeMandatoryTaxiSection(data,request,segments){
 if(data?.source!=="x-plane-apt.dat"||data.eligibleForProduction!==false)throw Error("Staging pack required");
 const runway=data.features.find(f=>f.id===request.runwayId&&f.kind==="runway");
 if(!runway||!request.runwayEnd||!runway.ref.split("/").includes(request.runwayEnd)||!surfaceRunwayAllowed(data,request.runwayEnd,request.modelId))throw Error("Mandatory taxi runway not permitted");
 return solveTaxiRoute(data,{standId:request.standId,modelId:request.modelId,runwayId:request.runwayId,runwayEnd:request.runwayEnd,runwayNodeId:request.runwayNodeId,direction:request.direction,speedKt:request.speedKt,routeMode:"mandatory-section",programmedSegment:validateProgrammedSegment(segments,true),wayIds:[],blockedWayIds:request.blockedWayIds,blockedEdges:request.blockedEdges,blockedNodeIds:request.blockedNodeIds},false);
}
function solveTaxiRoute(data,route,strictCorridor,runwayCorridor=null,arrivalRelease=null,loopCandidate=false){
 const mandatorySection=route.routeMode==="mandatory-section";
 const fixed=route.routeMode==="programmed"||mandatorySection?validateProgrammedSegment(route.programmedSegment,mandatorySection):null,fixedNodes=new Set(programmedSegmentNodes(fixed));
 const waypointMode=route.routeMode==="waypoints",waypoints=waypointMode?route.waypointNodeIds:[],corridor=route.routeMode==="corridor",network=route.routeMode==="network"||waypointMode||corridor||!!fixed,preferred=preferredTaxiwayCorridor(data,route.wayIds||[]),blocked=new Set(route.blockedWayIds||[]);
 const partial=route.routeMode==="partial";
 const blockedNodes=new Set(route.blockedNodeIds||[]),blockedEdges=new Set(route.blockedEdges||[]);
 const stand=data.features.find(f=>f.id===route.standId&&f.kind==="parking_position");
 if(!partial&&!stand)throw Error("Select a mapped aircraft parking stand (not a passenger gate).");
 if(partial&&route.direction!=="arrival")throw Error("Partial routes currently support arrivals only.");
 if(!["arrival","departure"].includes(route.direction))throw Error("Invalid taxi direction");
 const exit=arrivalRelease??route.runwayNodeId;
 if(arrivalRelease==null&&!runwayConnections(data,route.runwayId).includes(exit))throw Error("Select a mapped runway-to-taxiway connection.");
 const selected=route.wayIds||[];
 if(network&&(!Array.isArray(selected)||selected.length>2000||new Set(selected).size!==selected.length||selected.some(id=>!data.features.some(f=>f.id===id&&["taxiway","taxilane"].includes(f.kind)&&!f.area))))throw Error("Invalid preferred taxiway network.");
 const vias=network?[]:selected;
 if(!Array.isArray(vias)||vias.length>12||new Set(vias).size!==vias.length||vias.some(id=>!data.features.some(f=>f.id===id&&["taxiway","taxilane"].includes(f.kind)&&!f.area)))throw Error("Invalid preferred taxiways.");
 const adj=adjacency(data),nodes=new Set();
 for(const [from,edges] of adj){nodes.add(from);for(const e of edges)nodes.add(e.to);}
 if(waypointMode&&(!Array.isArray(waypoints)||!waypoints.length||waypoints.length>100||new Set(waypoints).size!==waypoints.length||waypoints.some(n=>!nodes.has(n))))throw Error("Select distinct mapped taxi waypoint nodes");
 const handoff=data.features.find(f=>f.id===route.handoffWayId&&["taxiway","taxilane"].includes(f.kind)&&!f.area);
 if(partial&&(!handoff||vias.at(-1)!==handoff.id||!handoff.nodeIds.includes(route.handoffNodeId)||!nodes.has(route.handoffNodeId)||route.handoffNodeId===exit))throw Error("Select a mapped handoff node on the final preferred taxiway.");
 const standNodes=partial?[route.handoffNodeId]:[...new Set((data.graph.positions.find(p=>p.featureId===stand.id)?.connectedNodeIds||[]).filter(n=>nodes.has(n)))];
 if(!standNodes.length)throw Error("This stand has no shared mapped taxiway node; no connection is assumed.");
 const starts=route.direction==="arrival"?[exit]:standNodes,targets=new Set(route.direction==="arrival"?standNodes:[exit]);
 // Keep incoming edge in the search state only for ordinary automatic routing.
 // Explicit saved corridors retain their existing priority and semantics.
 const smart=(mandatorySection||waypointMode||route.routeMode==="network"&&!selected.length&&!fixed&&!corridor)?smartTaxiProfile(route.modelId,route.speedKt):null;
 if(waypointMode&&route.modelId&&!smart)throw Error("Taxi waypoint aircraft turn profile unavailable");
 if(mandatorySection&&!smart)throw Error("Mandatory taxi aircraft turn profile unavailable");
 const runwayNodes=smart?new Set(data.features.filter(f=>f.kind==="runway"&&!f.area).flatMap(f=>f.nodeIds||[])):null;
 // The turn cost uses both incoming heading and incoming edge length.
 // Parallel directed edges with the same endpoints can have different lengths;
 // merging those states would prune a potentially cheaper feasible continuation.
 const key=(node,i,previous)=>node+":"+i+(smart?previous?":"+previous.from+":"+previous.lengthM:":start":""),dist=new Map(),prev=new Map(),heap=[];
 for(const node of starts){if(blockedNodes.has(node)||fixed&&fixedNodes.has(node)&&node!==fixed[0].from)continue;if(waypointMode&&waypoints.indexOf(node)>0)continue;const i=waypointMode&&node===waypoints[0]?1:0,k=key(node,i,null);dist.set(k,0);heapPush(heap,{node,i,cost:0,k,incoming:null});}
 let end=null,visited=0;
 while(heap.length){const cur=heapPop(heap);if(cur.cost!==dist.get(cur.k))continue;
 if(++visited>200000)throw Error("Route search limit reached. Select fewer preferred taxiways.");
 if(targets.has(cur.node)&&(waypointMode?cur.i===waypoints.length:fixed?cur.i===fixed.length:corridor?cur.i>0:cur.i===vias.length)){end=cur;break;}
 if(waypointMode&&targets.has(cur.node))continue;
 for(const e of adj.get(cur.node)||[]){
 if(blocked.has(e.wayId)||blockedNodes.has(e.to)||blockedEdges.has(e.from+":"+e.to)||!surfaceEdgeAllowed(data,e,route.modelId))continue;
 // Between ordered handoffs, do not leave a connected selected corridor merely to shorten the route.
 if(strictCorridor&&cur.i>0&&cur.i<vias.length&&!preferred.has(e.wayId))continue;
 if(runwayCorridor&&((route.direction==="departure"&&cur.i===vias.length)||(route.direction==="arrival"&&cur.i===0))&&!runwayCorridor.has(e.wayId))continue;
 let i=cur.i<vias.length&&vias[cur.i]===e.wayId?cur.i+1:cur.i;
 if(waypointMode){const index=waypoints.indexOf(e.to);if(index>=0&&index!==cur.i)continue;i=index===cur.i?cur.i+1:cur.i;}
 if(fixed){
  const required=fixed[cur.i],matches=required&&e.from===required.from&&e.to===required.to&&e.wayId===required.wayId;
  if(matches)i=cur.i+1;
  else if(cur.i===0){if(cur.node===fixed[0].from||fixedNodes.has(e.to)&&e.to!==fixed[0].from)continue;i=0;}
  else if(cur.i<fixed.length||fixedNodes.has(e.to))continue;
  else i=cur.i;
 }
 if(corridor){
  const on=preferred.has(e.wayId);
  if(route.direction==="departure"){
   // Once the preferred corridor is joined, remain on it to the runway.
   if(cur.i===1&&!on)continue;
   i=on?1:0;
  }else{
   // Start on the preferred runway exit; leave only for final stand access.
   if(cur.i===0&&!on||cur.i===2&&on)continue;
   i=on?1:2;
  }
 }
 // A partial route must arrive at the handoff along its final specified taxiway.
 if(partial&&e.to===route.handoffNodeId&&(i!==vias.length||e.wayId!==route.handoffWayId))continue;
 const edgeCost=smart?smartTaxiEdgeCost(smart,data.graph.nodes,cur.incoming,e,runwayNodes.has(e.to)&&!targets.has(e.to)):e.lengthM*(preferred.size&&!preferred.has(e.wayId)?8:1);
 const k=key(e.to,i,e),cost=cur.cost+edgeCost;
 if(!Number.isFinite(cost)||cost>800000||cost>=(dist.get(k)??Infinity))continue;
 dist.set(k,cost);prev.set(k,{key:cur.k,edge:e});heapPush(heap,{node:e.to,i,cost,k,incoming:smart?e:null});
 }}
 if(!end)throw Error("No connected taxi route satisfies this selection and mapped directions.");
 const edges=[];let k=end.k;while(prev.has(k)){const p=prev.get(k);edges.push(p.edge);k=p.key;}edges.reverse();
 if(!edges.length)throw Error("No taxi movement between the selected endpoints.");
 const path=[edges[0].from,...edges.map(e=>e.to)];
 const distanceM=edges.reduce((s,e)=>s+e.lengthM,0);
 const result={nodes:path,edges,distanceM,minutes:taxiMinutes(distanceM,route.speedKt),...(waypointMode?{waypointNodeIds:[...waypoints]}:{}),...(smart?{estimatedTaxiSeconds:estimatedTaxiSeconds(smart,end.cost),smartRouting:true}:{}),...((network||preferred.size)?{routingCost:end.cost,preferredDistanceM:edges.filter(e=>preferred.has(e.wayId)).reduce((sum,e)=>sum+e.lengthM,0)}:{})};
 if(new Set(path).size!==path.length&&!loopCandidate){
  if(smart)return retryLoopFreeSmartTaxi(data,route,strictCorridor,runwayCorridor,arrivalRelease,result);
  throw Error("Preferred taxiways require a loop; change their order or selection.");
 }
 return result;
}

// Only the automatic smart search can revisit a node with a different incoming
// heading. Branch on one directed edge of the first cycle: every simple path
// must omit at least one such edge. Each retry uses the same native solver and
// all original restrictions. Bound the rare fallback; never return a loop.
function retryLoopFreeSmartTaxi(data,route,strictCorridor,runwayCorridor,arrivalRelease,initial){
 const base=new Set(route.blockedEdges||[]),seen=new Set(["[]"]),queue=[{path:initial,extra:[],cost:initial.routingCost}];
 let attempts=0,best=null;
 const MAX_RETRIES=32;
 while(queue.length&&attempts<MAX_RETRIES){
  queue.sort((a,b)=>a.cost-b.cost);
  const cur=queue.shift();
  if(best&&cur.cost>=best.routingCost)break;
  const first=new Map();let cycle=[];
  for(const [i,n] of cur.path.nodes.entries()){
   if(first.has(n)){cycle=cur.path.edges.slice(first.get(n),i);break;}
   first.set(n,i);
  }
  for(const e of cycle){
   if(attempts>=MAX_RETRIES)break;
   const extra=[...cur.extra,e.from+":"+e.to].sort(),id=JSON.stringify(extra);
   if(seen.has(id))continue;seen.add(id);attempts++;
   let path;
   try{path=solveTaxiRoute(data,{...route,blockedEdges:[...base,...extra]},strictCorridor,runwayCorridor,arrivalRelease,true);}
   catch(error){if(!["No connected taxi route satisfies this selection and mapped directions.","No taxi movement between the selected endpoints.","Route search limit reached. Select fewer preferred taxiways."].includes(error.message))throw error;continue;}
   if(best&&path.routingCost>=best.routingCost)continue;
   if(new Set(path.nodes).size===path.nodes.length)best=path;
   else queue.push({path,extra,cost:path.routingCost});
  }
 }
 if(!best)throw Error("No loop-free taxi route found within bounded search.");
 return best;
}

// Resolve the best available profile; exact runway end and type override generic preferences.
export function selectTaxiwayNetwork(preferences,{direction,modelId,runwayId,runwayEnd,routeId}){
 return (preferences||[]).filter(p=>p.routeMode==="network"&&p.direction===direction&&(p.routeId==null||p.routeId===routeId)&&(!p.modelId||p.modelId===modelId)&&(!p.runwayId||p.runwayId===runwayId)&&(!p.runwayEnd||p.runwayEnd===runwayEnd)).sort((a,b)=>score(b)-score(a))[0]||null;
 function score(p){return (p.routeId!=null?100:0)+(p.modelId?16:0)+(p.runwayEnd?4:0)+(p.runwayId?2:0);}
}
// Caller supplies a stand and runway; try mapped connections if no exit was assigned.
export function computePreferredTaxiRoute(data,preferences,request){
 const profile=selectTaxiwayNetwork(preferences,request),nodes=request.runwayNodeId!=null?[request.runwayNodeId]:runwayConnections(data,request.runwayId);
 let best=null,lastError=null;
 for(const runwayNodeId of nodes){try{const path=computeTaxiRoute(data,{...request,routeMode:"network",runwayNodeId,wayIds:profile?.wayIds||[],speedKt:request.speedKt??profile?.speedKt??DEFAULT_TAXI_SPEED});if(!best||path.routingCost<best.routingCost)best={...path,runwayNodeId};}catch(e){lastError=e;}}
 if(!best)throw lastError||Error("No mapped runway connection available.");return best;
}

// Preferences are ranked suggestions, never mandatory operating restrictions.
// Always try a completely unrestricted mapped path after preferences fail.
export function taxiPreferenceOptions(preferences,request){
 // Legacy route preferences remain stored for later rebuilding, but are not used in automatic taxi planning.
 return [{mode:"network",wayIds:[],speedKt:DEFAULT_TAXI_SPEED,rank:0}];
}

// Match only the selected runway's real graph connections. Named taxiways
// can be split into several OSM ways; no artificial connectors are created.
function segmentRunwayAnchor(data,wayId,runwayEnd){
 if(!runwayEnd)return {ways:new Set([wayId]),nodes:[]};
 const ways=preferredTaxiwayCorridor(data,[wayId]),nodes=new Set(data.features.filter(f=>ways.has(f.id)).flatMap(f=>f.nodeIds||[]));
 const connections=data.features.filter(f=>f.kind==="runway"&&!f.area&&String(f.ref||"").toUpperCase().split(/[\s/;,]+/).includes(runwayEnd)).flatMap(f=>runwayConnections(data,f.id)).filter(n=>nodes.has(n));
 return {ways,nodes:[...new Set(connections)]};
}
export function computeTaxiSegment(data,{fromWayId,toWayId,viaWayId=null,fromNodeId=null,toNodeId=null,direction=null,runwayEnd=null}){
 const find=id=>data.features.find(f=>f.id===id&&!f.area&&["taxiway","taxilane"].includes(f.kind));
 const from=find(fromWayId),to=find(toWayId),via=viaWayId?find(viaWayId):null;
 if(!from||!to||from.id===to.id||viaWayId&&(!via||via.id===from.id||via.id===to.id))throw Error("Choose different mapped taxiways");
 if(fromNodeId!=null&&!from.nodeIds.includes(fromNodeId)||toNodeId!=null&&!to.nodeIds.includes(toNodeId))throw Error("Choose a node on the selected taxiway");
 const arrival=direction==="arrival",departure=direction==="departure";
 const fromAnchor=segmentRunwayAnchor(data,from.id,arrival?runwayEnd:null),toAnchor=segmentRunwayAnchor(data,to.id,departure?runwayEnd:null);
 const fromBound=arrival&&fromAnchor.nodes.length>0,toBound=departure&&toAnchor.nodes.length>0;
 const fromWays=fromBound?fromAnchor.ways:new Set([from.id]),toWays=toBound?toAnchor.ways:new Set([to.id]);
 if([...fromWays].some(id=>toWays.has(id)))throw Error("Choose different taxiway corridors");
 const adj=adjacency(data),runwayNodes=new Set(data.features.filter(f=>f.kind==="runway"&&!f.area).flatMap(f=>f.nodeIds||[]));
 const starts=fromBound?fromAnchor.nodes:fromNodeId==null?from.nodeIds:[fromNodeId],targets=new Set(toBound?toAnchor.nodes:toNodeId==null?to.nodeIds:[toNodeId]);
 // Phase 0: on the first taxiway. Phase 1: via not yet traversed.
 // Phase 2: ready for final corridor. Phase 3: stay on final corridor.
 const key=(n,i)=>n+":"+i,dist=new Map(),prev=new Map(),heap=[];
 for(const n of starts)if(fromBound||!runwayNodes.has(n)){const k=key(n,0);dist.set(k,0);heapPush(heap,{node:n,i:0,cost:0,k});}
 let end=null,visited=0;
 while(heap.length){
  const cur=heapPop(heap);if(cur.cost!==dist.get(cur.k))continue;if(++visited>200000)throw Error("Segment search limit reached");
  if(cur.i===3&&targets.has(cur.node)){end=cur;break;}
  for(const e of adj.get(cur.node)||[]){
   if(runwayNodes.has(e.to)&&!(toBound&&targets.has(e.to)&&toWays.has(e.wayId)))continue;
   let i=cur.i;
   if(i===0){
    // For runway-bound arrivals, follow the connected exit to the tapped
    // feature before leaving its named corridor; for other starts require
    // the selected way as the first edge.
    if(!fromWays.has(e.wayId))continue;
    if(!fromBound||e.wayId===from.id)i=via?1:2;
   }else if(i===1){if(e.wayId===via?.id)i=2;}
   else if(i===2&&toWays.has(e.wayId)){if(toBound||targets.has(e.to))i=3;}
   else if(i===3&&!toWays.has(e.wayId))continue;
   if(runwayNodes.has(e.to)&&i!==3)continue;
   const k=key(e.to,i),cost=cur.cost+e.lengthM;
   if(cost>800000||cost>=(dist.get(k)??Infinity))continue;dist.set(k,cost);prev.set(k,{key:cur.k,edge:e});heapPush(heap,{node:e.to,i,cost,k});
  }
 }
 if(!end)throw Error("No connected directed taxi segment found");
 const edges=[];let k=end.k;while(prev.has(k)){const p=prev.get(k);edges.push(p.edge);k=p.key;}edges.reverse();
 const segment=validateProgrammedSegment(edges),distanceM=edges.reduce((s,e)=>s+e.lengthM,0);
 return {segment,nodes:programmedSegmentNodes(segment),distanceM,minutes:taxiMinutes(distanceM),runwayConnected:!!(fromBound||toBound)};
}

// Repair an old short variant by extending only the runway-side corridor.
// Keep the original edges unchanged; return null if no safe extension exists.
export function extendProgrammedTaxiToRunway(data,raw,{direction,runwayEnd}){
 const segment=validateProgrammedSegment(raw);if(!segment||!["arrival","departure"].includes(direction))return null;
 const arrival=direction==="arrival",edge=arrival?segment[0]:segment.at(-1),node=arrival?edge.from:edge.to;
 const anchor=segmentRunwayAnchor(data,edge.wayId,runwayEnd);
 if(!anchor.nodes.length)return null;
 if(anchor.nodes.includes(node))return segment;
 const used=new Set(programmedSegmentNodes(segment));used.delete(node);
 const runwayNodes=new Set(data.features.filter(f=>f.kind==="runway"&&!f.area).flatMap(f=>f.nodeIds||[])),targets=new Set(anchor.nodes);
 const original=adjacency(data),adj=arrival?new Map():original;
 if(arrival)for(const edges of original.values())for(const e of edges){if(!adj.has(e.to))adj.set(e.to,[]);adj.get(e.to).push({from:e.to,to:e.from,wayId:e.wayId,lengthM:e.lengthM});}
 const heap=[{node,cost:0}],dist=new Map([[node,0]]),prev=new Map();let end=null;
 while(heap.length){const cur=heapPop(heap);if(cur.cost!==dist.get(cur.node))continue;if(targets.has(cur.node)){end=cur.node;break;}
  for(const e of adj.get(cur.node)||[]){if(!anchor.ways.has(e.wayId)||used.has(e.to)||runwayNodes.has(e.to)&&!targets.has(e.to))continue;
   const cost=cur.cost+e.lengthM;if(cost>=(dist.get(e.to)??Infinity))continue;dist.set(e.to,cost);prev.set(e.to,e);heapPush(heap,{node:e.to,cost});
  }
 }
 if(end===null)return null;
 const tail=[];for(let n=end;n!==node;){const e=prev.get(n);tail.push(e);n=e.from;}tail.reverse();
 try{return validateProgrammedSegment(arrival?[...tail.reverse().map(e=>({...e,from:e.to,to:e.from})),...segment]:[...segment,...tail]);}catch{return null;}
}

// Cache by immutable graph and original segment identity; repeated runway candidates
// and forecasts reuse the same validated completion. Partial non-runway segments remain partial.
const programmedCompletionCache=new WeakMap();
export function effectiveProgrammedSegment(data,raw,{direction,runwayEnd}){
 if(!runwayEnd||!raw?.length||!["arrival","departure"].includes(direction))return raw;
 let bySegment=programmedCompletionCache.get(data.graph.edges);
 if(!bySegment){bySegment=new WeakMap();programmedCompletionCache.set(data.graph.edges,bySegment);}
 let byDirection=bySegment.get(raw);
 if(!byDirection){byDirection=new Map();bySegment.set(raw,byDirection);}
 const key=direction+":"+runwayEnd;
 if(byDirection.has(key))return byDirection.get(key);
 const edge=direction==="arrival"?raw[0]:raw.at(-1),anchor=segmentRunwayAnchor(data,edge.wayId,runwayEnd);
 const effective=anchor.nodes.length?extendProgrammedTaxiToRunway(data,raw,{direction,runwayEnd}):raw;
 byDirection.set(key,effective);return effective;
}

// POE arrival release adapter. The caller verifies the exact mapped release
// node, actual heading and prior exit path. Never synthesize a runway link.
export function computeTaxiRouteFromArrivalRelease(data,request,releaseNodeId){
 if(request.direction!=="arrival"||!Number.isSafeInteger(releaseNodeId)||!data.graph.nodes[releaseNodeId])throw Error("Invalid mapped arrival release");
 if(data.features.some(f=>f.kind==="runway"&&!f.area&&f.nodeIds?.includes(releaseNodeId)))throw Error("Arrival release still on runway");
 return solveTaxiRoute(data,{...request,routeMode:request.waypointNodeIds!=null?"waypoints":"network",wayIds:request.waypointNodeIds!=null?[]:request.wayIds,programmedSegment:null,operatingNetwork:null},false,null,releaseNodeId);
}


// Same directed taxiway adjacency as normal taxi routing; no runway traversal.
// Bounded alternative search per first edge, retaining incoming edge in the
// search state so a shorter but impossible reversal cannot suppress a route.
export function computeStandTransferRoutes(data,start,target,canTurn=()=>true,modelId=null){
 if(start===target)return [];
 const adj=adjacency(data),blocked=new Set((data.features||[]).filter(f=>f.kind==="runway").flatMap(f=>f.nodeIds||[]));
 if(blocked.has(start)||blocked.has(target))return [];
 const results=[];
 for(const first of (adj.get(start)||[]).filter(e=>!blocked.has(e.to)&&surfaceEdgeAllowed(data,e,modelId,"tow")).sort((a,b)=>a.to-b.to)){
  const heap=[],best=new Map(),initial={node:first.to,previous:start,cost:first.lengthM,edges:[first],nodes:[start,first.to]};
  heapPush(heap,initial);best.set(start+":"+first.to,first.lengthM);
  // Positive-cost directed edge states give a finite graph search; no distance cutoff.
  while(heap.length){
   const cur=heapPop(heap),key=cur.previous+":"+cur.node;
   if(cur.cost!==best.get(key))continue;
   if(cur.node===target){if(canTurn(cur.previous,cur.node,null)){results.push({nodes:cur.nodes,edges:cur.edges,distanceM:cur.cost});break;}continue;}
   for(const e of adj.get(cur.node)||[]){
    if(blocked.has(e.to)||cur.nodes.includes(e.to)||!canTurn(cur.previous,cur.node,e.to)||!surfaceEdgeAllowed(data,e,modelId,"tow"))continue;
    const cost=cur.cost+e.lengthM,k=cur.node+":"+e.to;
    if(!Number.isFinite(cost)||cost>=(best.get(k)??Infinity))continue;
    best.set(k,cost);heapPush(heap,{node:e.to,previous:cur.node,cost,edges:[...cur.edges,e],nodes:[...cur.nodes,e.to]});
   }
  }
 }
 return results.sort((a,b)=>a.distanceM-b.distanceM||a.nodes[1]-b.nodes[1]);
}
