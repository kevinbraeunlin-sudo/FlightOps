import {getAircraft} from "./aircraft.js";
import {xpStagedAircraftSupported} from "./xpStagedAircraft.js";
import {aircraftCode} from "./standCodes.js";
import {inferXpPushbacks} from "./xplanePushbackTrial.js";
import {attachXpTaxiOut} from "./xplaneTaxiOutTrial.js";
import {xpContourSurface,xpDiagnosticStandCompatibility} from "./xplaneFleetContourAudit.js";
import {xpSourceNodeIndex} from "./xplaneMandatoryTaxi.js";
import {recoverXpStandAccessCandidates,buildXpStandAccessCandidates} from "./xplaneStandAccessTrial.js";
import {surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
import {xpDepartureBlockedRunwayNodes} from "./xpDepartureCrossingPreflight.js";
// Explicit model-specific staged trials. Never reuse Code C local access for Code E.
export function xpBaselineDepartureTrials(pack,source,preview,modelId){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false||pack.code!==(source.metadata?.icao_id||source.metadata?.icao_code||source.ident)||preview.airportId!==pack.airportId)throw Error("Matched staging source required");
 if(modelId==="a320-200"&&pack.code==="MMMX")return pack.xpStandAccess||[];
 if(!xpStagedAircraftSupported(modelId))throw Error("Unsupported staged departure model");
 const code=aircraftCode(getAircraft(modelId)?.wingspanM),options={minimumCode:code,diagnostic:true,...(pack.code==="MMMX"?{}:{reference:{lat:pack.lat,lng:pack.lng}})},index=xpSourceNodeIndex(pack);
 if(!code)throw Error("Unknown model code");
 const ordinary=attachXpTaxiOut(inferXpPushbacks(source,preview.pavement,preview.runways,options),source,preview.pavement,preview.runways,options).filter(t=>t.aligned&&t.taxiOut&&t.towSourceCode>=code&&t.taxiOut.sourceEdges.every(e=>e.code&&e.code>=code)).map(trial=>({standId:"xp-stand/"+trial.standIndex,trial,networkEndNode:index.get(trial.taxiOut.networkEndNode),verified:false,departureOnly:true}));
 // Independent curved reverse access for unresolved gates. The tug backs
 // along a bounded paved curve, stops aligned on an existing two-way,
 // code-compatible edge, then the aircraft taxis forward to its real node.
 // Never reverse an arrival path or create a synthetic network edge.
 const known=new Set(ordinary.map(x=>x.standId)),surface=xpContourSurface(preview,{lat:pack.lat,lng:pack.lng}),model=getAircraft(modelId);
 const unresolved=source.stands.flatMap((s,i)=>s.kind==="gate"&&!known.has("xp-stand/"+i)&&xpDiagnosticStandCompatibility(pack,source,model,i).eligible?[i]:[]);
 const curved=buildXpStandAccessCandidates(source,surface,code,"pushback",unresolved,{extended:true,alternatives:true}).filter(c=>c.taxiSamples?.length>=2&&index.has(c.networkSourceNode));
 return [...ordinary,...curved.map(c=>({standId:"xp-stand/"+c.standIndex,networkEndNode:index.get(c.networkSourceNode),verified:false,departureOnly:true,trial:{standIndex:c.standIndex,name:c.name,connection:"independent-curved-pushback",towSourceCode:c.sourceCode,towSourceNodes:c.sourceNodes,aligned:{samples:c.samples,length:c.lengthM,taxiHeading:c.samples.at(-1).heading},taxiOut:{samples:c.taxiSamples,length:c.taxiSamples.at(-1).s,networkEndNode:c.networkSourceNode,sourceEdges:[{from:c.directedSourceNodes[0],to:c.directedSourceNodes[1],code:c.sourceCode,name:source.edges[c.edgeIndex].name}]}}}))];
}
export function buildXpBaselineMovement(pack,source,preview,{modelId="a320-200",standId=null,runwayEnd="05R",includeDepartureAlternatives=false,departureTrials=null,departureOnly=false,departureWaypointNodeIds=null,allowDepartureCrossings=false}={}){
 // First functional slice: use existing A320 stand trial and independent forward arrival.
 // This is a staged controller input candidate, not an operational pack or ATC clearance.
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 if(!xpStagedAircraftSupported(modelId))throw Error("Unsupported baseline movement model");
 const model=getAircraft(modelId),code=aircraftCode(model?.wingspanM);
 const runway=pack.features.find(f=>f.id.startsWith("xp-runway/")&&f.ref.split("/").includes(runwayEnd));
 if(!runway||!surfaceRunwayAllowed(pack,runwayEnd,modelId))throw Error("Runway not permitted");
 const surface=xpContourSurface(preview,{lat:pack.lat,lng:pack.lng}),index=xpSourceNodeIndex(pack);
 const distance=(a,b)=>{const p=surface.xy(a),q=surface.xy(b);return Math.hypot(p.x-q.x,p.y-q.y);};
 const coordinates=n=>{const p=pack.graph.nodes[n];if(!p)throw Error("Missing mapped node");return [p.lon,p.lat];};
 const bearing=(a,b)=>{const p=surface.xy(a),q=surface.xy(b);return (Math.atan2(q.x-p.x,q.y-p.y)*180/Math.PI+360)%360;};
 const turn=(a,b)=>Math.abs((a-b+540)%360-180);
 const choices=(departureTrials??xpBaselineDepartureTrials(pack,source,preview,modelId)).filter(a=>a.trial?.aligned?.samples?.length&&a.trial?.taxiOut?.samples?.length&&a.networkEndNode&&(!standId||a.standId===standId));
 const failures=[];
 for(const a of choices){
  const i=a.trial.standIndex,stand=source.stands[i],match=xpDiagnosticStandCompatibility(pack,source,model,i);
  if(!match.eligible||!stand||a.standId!=="xp-stand/"+i)continue;
  if(modelId!=="a320-200"&&(!a.trial.towSourceCode||a.trial.towSourceCode<code||!a.trial.taxiOut.sourceEdges?.length||a.trial.taxiOut.sourceEdges.some(e=>!e.code||e.code<code)))continue;
  const arrival=departureOnly?null:recoverXpStandAccessCandidates(source,surface,code,"arrival",[i])[0];
  if(!departureOnly&&!arrival){failures.push({standId:a.standId,reason:"arrival-unresolved"});continue;}
  const push=a.trial.aligned.samples,out=a.trial.taxiOut.samples,ins=arrival?.samples,arrNode=arrival?index.get(arrival.networkSourceNode):null,depNode=a.networkEndNode;
  if(index.get(a.trial.taxiOut.networkEndNode)!==depNode||distance(push[0].coordinates,stand.coordinates)>.5||distance(push.at(-1).coordinates,out[0].coordinates)>.5||turn(push.at(-1).heading,out[0].heading)>2||distance(out.at(-1).coordinates,coordinates(depNode))>.5||!departureOnly&&(!arrNode||distance(ins[0].coordinates,coordinates(arrNode))>.5||distance(ins.at(-1).coordinates,stand.coordinates)>.5)){
   failures.push({standId:a.standId,reason:"discontinuous-stand-path"});continue;
  }
  const routeFor=(direction,node,local)=>{
   const data={...pack,graph:{...pack.graph,positions:pack.graph.positions.map(p=>p.featureId===a.standId?{...p,connectedNodeIds:[node]}:p)}};
   // Initial slice uses a single runway without crossing any other runway.
   // Native controller will still be needed to release/hold at this runway.
   const allRunwayNodes=[...new Set(pack.features.filter(f=>f.id.startsWith("xp-runway/")).flatMap(f=>f.nodeIds))],results=[],errors=[];
   // Apply the actual handoff heading before shortest-path selection. A
   // rejected first turn must not hide an alternate forward mapped route.
   const blockedEdges=direction==="departure"?pack.graph.edges.flatMap(e=>{if(!["taxiway","taxilane"].includes(e.kind))return [];const next=e.from===node?e.to:e.to===node?e.from:null;return next!=null&&turn(bearing(coordinates(node),coordinates(next)),local.heading)>90?[node+":"+next]:[];}):[];
   for(const runwayNodeId of runwayConnections(data,runway.id)){
    try{
     const path=computeTaxiRoute(data,{standId:a.standId,modelId,runwayId:runway.id,runwayEnd,runwayNodeId,direction,routeMode:"network",wayIds:[],speedKt:22.5,blockedNodeIds:direction==="departure"?xpDepartureBlockedRunwayNodes(pack,runway,runwayNodeId,allowDepartureCrossings):allRunwayNodes.filter(n=>n!==runwayNodeId),blockedEdges,...(direction==="departure"&&departureWaypointNodeIds!==null?{waypointNodeIds:departureWaypointNodeIds}:{})});
     const expected=direction==="arrival"?[runwayNodeId,node]:[node,runwayNodeId];
     if(path.nodes[0]!==expected[0]||path.nodes.at(-1)!==expected[1]||path.nodes.length<2)continue;
     const h=direction==="arrival"?bearing(coordinates(path.nodes.at(-2)),coordinates(node)):bearing(coordinates(node),coordinates(path.nodes[1]));
     if(turn(h,local.heading)>90)continue;
     results.push({path,runwayNodeId,headingChangeDeg:turn(h,local.heading)});
    }catch(e){errors.push({runwayNodeId,reason:String(e?.message||e)});}
   }
   if(!results.length&&direction==="departure")failures.push({standId:a.standId,reason:"network-handoff-rejected",node,heading:local.heading,blockedEdges,errors});
   results.sort((a,b)=>a.path.distanceM-b.path.distanceM||a.runwayNodeId-b.runwayNodeId);
   return direction==="departure"&&includeDepartureAlternatives?results:results[0]||null;
  };
  const dep=routeFor("departure",depNode,out.at(-1)),arr=departureOnly?null:routeFor("arrival",arrNode,ins[0]);
  if(!dep||Array.isArray(dep)&&!dep.length){failures.push({standId:a.standId,reason:"native-departure-route-unresolved"});continue;}
  if(!departureOnly&&!arr){failures.push({standId:a.standId,reason:"native-arrival-route-unresolved"});continue;}
  return {status:"baseline-paths-ready",standId:a.standId,modelId,runwayEnd,runwayId:runway.id,departure:{pushback:push,taxiOut:out,network:Array.isArray(dep)?dep[0]:dep,...(includeDepartureAlternatives?{alternatives:dep}:{})},arrival:departureOnly?null:{network:arr,taxiIn:ins},blockers:["native-controller-acceptance","runway-hold-and-release"],operational:false,productionReady:false};
 }
 return {status:"no-baseline-paths",modelId,runwayEnd,failures,operational:false,productionReady:false};
}
