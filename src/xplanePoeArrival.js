// Generic isolated arrival access preflight. Existing source geometry and directed
// native routing only; no movement authority, stand reservation or arrival clearance.
import {getAircraft} from "./aircraft.js";
import {xpStagedAircraftSupported} from "./xpStagedAircraft.js";
import {aircraftCode,CODE_LIMITS} from "./standCodes.js";
import {xpContourSurface,xpDiagnosticStandCompatibility} from "./xplaneFleetContourAudit.js";
import {recoverXpStandAccessCandidates,buildXpStandAccessCandidates} from "./xplaneStandAccessTrial.js";
import {xpSourceNodeIndex} from "./xplaneMandatoryTaxi.js";
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
import {liveGroundPath,livePose,runwayBarriers,liveRunwayIntrusion,liveSweep,liveShapesConflict} from "./liveAircraftGround.js";
import {surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
import {verifiedTaxiInLimit} from "./taxiInProtection.js";
import {bearing,distance} from "./runwayPlanning.js";
import {validateStand} from "./gatePlanning.js";
import {xpArrivalCase} from "./xpStagingCases.js";
const point=c=>({lat:c[1],lng:c[0]}),coord=n=>({lat:n.lat,lng:n.lon});
const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((a-b+540)%360-180);
// Exclude only the directed incoming edges that would require a reverse
// or >90 degree turn at the verified local forward-arrival handoff.
export function arrivalHandoffBlockedEdges(data,anchor,heading){
 const node=data.graph.nodes[anchor];if(!node||!Number.isFinite(heading))throw Error("Invalid arrival handoff");
 const result=new Set();
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind))continue;
  const from=e.to===anchor?e.from:e.from===anchor?e.to:null,previous=data.graph.nodes[from];
  if(previous&&turn(bearing(coord(previous),coord(node)),heading)>90)result.add(from+":"+anchor);
 }
 return [...result];
}
// Source-bound special-heavy preflight only. Never broaden existing package
// combinations or route permissions for other aircraft/airports.
function heavyCrossingScope(pack,modelId,standId){
 return pack.code==="MMMX"&&modelId==="a380-800"&&["xp-stand/33","xp-stand/36"].includes(standId)&&pack.xpHeavyChart?.stands.some(s=>s.standId===standId&&s.status==="matched"&&s.modelIds.includes(modelId));
}
// Start at the mapped runway connection, NOT an invented release point.
// This is only a network/geometry probe; live rollout still needs its own
// braking, exit reservation and verified actual taxi handoff.
function verifiedCrossingArrival(pack,airport,barriers,rw,route,points,modelId){
 const full=[...route.nodes.map(n=>coord(pack.graph.nodes[n])),...points.slice(1)];
 const path=liveGroundPath(full,modelId,22.5),own=barriers.filter(b=>rw.ref.split("/").includes(b.key.split("/")[0])&&rw.ref.split("/").includes(b.key.split("/")[1])),foreign=barriers.filter(b=>!own.includes(b));
 if(!own.length||!foreign.length)return false;
 let from=null,seenOwn=false;
 for(let s=0;s<path.length;s+=1){
  const shapes=liveSweep(path,s,Math.min(s+1,path.length),airport,true),onOwn=liveShapesConflict(shapes,own.map(b=>b.shape));
  if(onOwn)seenOwn=true;
  if(liveShapesConflict(shapes,foreign.map(b=>b.shape))&&from===null)return false;
  if(seenOwn&&!onOwn){from=s;break;}
 }
 if(from===null||from<=0||liveShapesConflict(liveSweep(path,from,path.length,airport,true),own.map(b=>b.shape)))return false;
 const limit=verifiedTaxiInLimit(path,barriers,airport,from);
 return !!limit&&limit.kind==="runway crossing required";
}
export function stageXpArrivalAccess(pack,source,preview,{modelId="a320-200",standIds=null}={}){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false||pack.code!==(source.metadata?.icao_id||source.metadata?.icao_code||source.ident)||preview.airportId!==pack.airportId)throw Error("Matched staging source required");
 const model=getAircraft(modelId),code=aircraftCode(model?.wingspanM);
 if(!xpStagedAircraftSupported(modelId)||!code)throw Error("Unsupported staged arrival model");
 const airport={id:pack.airportId,icao:pack.code,lat:pack.lat,lng:pack.lng},surface=xpContourSurface(preview,airport),index=xpSourceNodeIndex(pack),barriers=runwayBarriers(pack,airport);
 const stands=source.stands.map((s,i)=>({s,i})).filter(({s,i})=>s.kind==="gate"&&Object.hasOwn(CODE_LIMITS,s.maxCode)&&CODE_LIMITS[s.maxCode]>=CODE_LIMITS[code]&&(modelId==="a320-200"||xpDiagnosticStandCompatibility(pack,source,model,i).eligible));
 if(standIds!==null&&(!Array.isArray(standIds)||!standIds.length||new Set(standIds).size!==standIds.length||standIds.some(id=>!/^xp-stand\/\d+$/.test(id))))throw Error("Invalid exact arrival stand scope");
 const requested=standIds===null?stands:stands.filter(({i})=>standIds.includes("xp-stand/"+i));
 const result=[],excluded=(standIds??[]).filter(id=>!requested.some(({i})=>id==="xp-stand/"+i)).map(standId=>({standId,reason:"Stand not compatible with native arrival scope"}));
 const runwayFeatures=pack.features.filter(f=>f.id.startsWith("xp-runway/")),allRunwayNodes=[...new Set(runwayFeatures.flatMap(f=>f.nodeIds))];
 for(const {s,i} of requested){
  const standId="xp-stand/"+i,first=recoverXpStandAccessCandidates(source,surface,code,"arrival",[i])[0];
  const failures=[],seen=new Set(),heavy=heavyCrossingScope(pack,modelId,standId);let selected=null;
  function verify(local){
  const key=JSON.stringify([local.networkSourceNode,local.edgeIndex,local.directedSourceNodes,local.joinFraction]);
  if(seen.has(key))return null;seen.add(key);
  let anchor=null,blockedEdges=[],rejected={routing:0,endpoint:0,heading:0},routeErrors=new Map();
  try{
   anchor=index.get(local.networkSourceNode);const points=local.samples.map(p=>point(p.coordinates)),position=point(s.coordinates);
   if(!anchor||metres(points[0],coord(pack.graph.nodes[anchor]))>.1||metres(points.at(-1),position)>.1)throw Error("Arrival handoff mismatch");
   const path=liveGroundPath(points,modelId,22.5),park=livePose(path,path.length);
   if(turn(park.heading,s.headingTrue)>5||liveRunwayIntrusion(park,modelId,airport,barriers).length)throw Error("Native parked pose invalid");
   for(let d=0;d<=path.length;d=Math.min(path.length,d+1)){
    const p=livePose(path,d);if(!surface.paved(surface.xy([p.lng,p.lat]))||liveRunwayIntrusion(p,modelId,airport,barriers).length)throw Error("Native arrival access outside protected apron");
    if(d===path.length)break;
   }
   const data={...pack,graph:{...pack.graph,positions:pack.graph.positions.map(p=>p.featureId===standId?{...p,connectedNodeIds:[anchor]}:p)}},connections=[];
   const heading=livePose(path,0).heading;
   blockedEdges=arrivalHandoffBlockedEdges(data,anchor,heading);
   for(const rw of runwayFeatures)for(const runwayNodeId of runwayConnections(data,rw.id))for(const runwayEnd of rw.ref.split("/")){
    if(heavy&&!surfaceRunwayAllowed(airport,runwayEnd,modelId))continue;
    for(const allowCrossing of heavy?[false,true]:[false])try{
     const route=computeTaxiRoute(data,{standId,modelId,runwayId:rw.id,runwayEnd,runwayNodeId,direction:"arrival",routeMode:"network",wayIds:[],speedKt:22.5,blockedNodeIds:(allowCrossing?rw.nodeIds:allRunwayNodes).filter(n=>n!==runwayNodeId),blockedEdges});
     if(route.nodes.length<2||route.nodes[0]!==runwayNodeId||route.nodes.at(-1)!==anchor){rejected.endpoint++;continue;}
     if(turn(bearing(coord(pack.graph.nodes[route.nodes.at(-2)]),coord(pack.graph.nodes[anchor])),heading)>90){rejected.heading++;continue;}
     if(allowCrossing&&!verifiedCrossingArrival(pack,airport,barriers,rw,route,points,modelId))throw Error("Unverified physical arrival crossing");
     connections.push({runwayId:rw.id,runwayEnd,runwayNodeId,nodes:route.nodes,distanceM:route.distanceM,...(allowCrossing?{crossingPreflight:true}:{})});break;
     }catch(e){rejected.routing++;const reason=String(e?.message||e);routeErrors.set(reason,(routeErrors.get(reason)??0)+1);}
   }
   if(!connections.length)throw Error("No directed runway-to-arrival-access route");
   return {standId,label:s.name,standCode:s.maxCode,position,heading:s.headingTrue,arrivalNodeId:anchor,arrivalPoints:points,connections,operational:false};
  }catch(e){failures.push({sourceNode:local.networkSourceNode,anchor,edgeIndex:local.edgeIndex,sourceNodes:local.directedSourceNodes,reason:String(e?.message||e),blockedEdges,rejected,routeErrors:Object.fromEntries(routeErrors)});return null;}
  }
  // Keep the existing first valid path. Only failed local/native/network
  // checks trigger the bounded alternative search; no new graph links.
  if(first)selected=verify(first);
  if(!selected){
   for(const candidate of buildXpStandAccessCandidates(source,surface,code,"arrival",[i],{extended:true,alternatives:true})){
    selected=verify(candidate);if(selected)break;
   }
  }
  if(selected)result.push(selected);
  else excluded.push({standId,reason:failures[0]?.reason??"Independent arrival path unresolved",attempts:failures,...(heavy?{localCandidates:seen.size}:{})});
 }
 return {airportId:pack.airportId,icao:pack.code,modelId,status:result.length?"arrival-candidates-ready":"arrival-candidates-blocked",candidates:result,excluded,operational:false,productionReady:false};
}


// A read-only adapter for the explicit isolated native arrival exercise.
// Keep the original arrival direction, represented by the native schema's
// stand-to-network access storage order. This is NOT a departure lead-in.
export function stageXpArrivalStands(pack,source,preview,modelId,options={}){
 const audit=stageXpArrivalAccess(pack,source,preview,{...options,modelId}),stands=[],excluded=[...audit.excluded];
 for(const c of audit.candidates){
  try{
   stands.push(validateStand({id:c.standId,label:c.label,remote:false,maxWingspanM:CODE_LIMITS[c.standCode],standCode:c.standCode,capacitySource:"published-pack",parkingVersion:2,terminalNear:true,position:c.position,heading:c.heading,nodeId:c.arrivalNodeId,accessPath:[...c.arrivalPoints].reverse(),xpArrivalOnly:true},{allowXpArrival:true}));
  }catch(e){excluded.push({standId:c.standId,reason:String(e?.message||e)});}
 }
 return {airportId:pack.airportId,icao:pack.code,fetchedAt:pack.fetchedAt,modelId,stands,excluded,...(options.standIds?{connections:audit.candidates.filter(c=>stands.some(s=>s.id===c.standId)).map(c=>({standId:c.standId,connections:c.connections}))}:{}),status:stands.length?"ready":"blocked",operational:false,productionReady:false};
}
// Admission belongs to the exact staged destination and model. Never use
// source-only stand IDs for a normal OSM or production airport.
export function xpArrivalStandAdmitted(ctx,stand,modelId){
 const data=ctx.data,selected=xpArrivalCase(ctx,stand,modelId);
 if(!selected)return false;
 const {arrival:trial,air}=selected;
 if(!stand?.xpArrivalOnly||data?.source!=="x-plane-apt.dat"||data.eligibleForProduction!==false||air?.arrivalTaxi!==true||air?.operational!==false||air?.productionReady!==false||air.destinationId!==data.airportId||air.destinationFetchedAt!==data.fetchedAt||air.modelId!==modelId||trial?.status!=="ready"||trial.airportId!==data.airportId||trial.icao!==data.code||trial.fetchedAt!==data.fetchedAt||trial.modelId!==modelId||trial.operational!==false||trial.productionReady!==false)return false;
 const feature=data.features.find(f=>f.id===stand.id&&f.kind==="parking_position");
 if(!feature||feature.ref!==stand.label||feature.xpMaxCode!==stand.standCode||!data.graph.nodes[stand.nodeId])return false;
 const match=trial.stands.find(s=>s.id===stand.id);
 return !!match&&JSON.stringify(match)===JSON.stringify(stand);
}
