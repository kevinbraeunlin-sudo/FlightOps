// Generic isolated arrival access preflight. Existing source geometry and directed
// native routing only; no movement authority, stand reservation or arrival clearance.
import {getAircraft} from "./aircraft.js";
import {aircraftCode,CODE_LIMITS} from "./standCodes.js";
import {xpContourSurface,xpDiagnosticStandCompatibility} from "./xplaneFleetContourAudit.js";
import {recoverXpStandAccessCandidates} from "./xplaneStandAccessTrial.js";
import {xpSourceNodeIndex} from "./xplaneMandatoryTaxi.js";
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
import {liveGroundPath,livePose,runwayBarriers,liveRunwayIntrusion} from "./liveAircraftGround.js";
import {bearing,distance} from "./runwayPlanning.js";
const point=c=>({lat:c[1],lng:c[0]}),coord=n=>({lat:n.lat,lng:n.lon});
const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((a-b+540)%360-180);
export function stageXpArrivalAccess(pack,source,preview,{modelId="a320-200"}={}){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false||pack.code!==(source.metadata?.icao_id||source.metadata?.icao_code||source.ident)||preview.airportId!==pack.airportId)throw Error("Matched staging source required");
 const model=getAircraft(modelId),code=aircraftCode(model?.wingspanM);
 if(!["a320-200","777-300er"].includes(modelId)||!code)throw Error("Unsupported staged arrival model");
 const airport={id:pack.airportId,icao:pack.code,lat:pack.lat,lng:pack.lng},surface=xpContourSurface(preview,airport),index=xpSourceNodeIndex(pack),barriers=runwayBarriers(pack,airport);
 const stands=source.stands.map((s,i)=>({s,i})).filter(({s,i})=>s.kind==="gate"&&Object.hasOwn(CODE_LIMITS,s.maxCode)&&CODE_LIMITS[s.maxCode]>=CODE_LIMITS[code]&&(modelId==="a320-200"||xpDiagnosticStandCompatibility(pack,source,model,i).eligible));
 const result=[],excluded=[];
 const runwayFeatures=pack.features.filter(f=>f.id.startsWith("xp-runway/")),allRunwayNodes=[...new Set(runwayFeatures.flatMap(f=>f.nodeIds))];
 for(const {s,i} of stands){
  const standId="xp-stand/"+i,local=recoverXpStandAccessCandidates(source,surface,code,"arrival",[i])[0];
  if(!local){excluded.push({standId,reason:"Independent arrival path unresolved"});continue;}
  try{
   const anchor=index.get(local.networkSourceNode),points=local.samples.map(p=>point(p.coordinates)),position=point(s.coordinates);
   if(!anchor||metres(points[0],coord(pack.graph.nodes[anchor]))>.1||metres(points.at(-1),position)>.1)throw Error("Arrival handoff mismatch");
   const path=liveGroundPath(points,modelId,22.5),park=livePose(path,path.length);
   if(turn(park.heading,s.headingTrue)>5||liveRunwayIntrusion(park,modelId,airport,barriers).length)throw Error("Native parked pose invalid");
   for(let d=0;d<=path.length;d=Math.min(path.length,d+1)){
    const p=livePose(path,d);if(!surface.paved(surface.xy([p.lng,p.lat]))||liveRunwayIntrusion(p,modelId,airport,barriers).length)throw Error("Native arrival access outside protected apron");
    if(d===path.length)break;
   }
   const data={...pack,graph:{...pack.graph,positions:pack.graph.positions.map(p=>p.featureId===standId?{...p,connectedNodeIds:[anchor]}:p)}},connections=[];
   for(const rw of runwayFeatures)for(const runwayNodeId of runwayConnections(data,rw.id))for(const runwayEnd of rw.ref.split("/")){
    try{
     const route=computeTaxiRoute(data,{standId,modelId,runwayId:rw.id,runwayEnd,runwayNodeId,direction:"arrival",routeMode:"network",wayIds:[],speedKt:22.5,blockedNodeIds:allRunwayNodes.filter(n=>n!==runwayNodeId)});
     if(route.nodes.length<2||route.nodes.at(-1)!==anchor||turn(bearing(coord(pack.graph.nodes[route.nodes.at(-2)]),coord(pack.graph.nodes[anchor])),livePose(path,0).heading)>90)continue;
     connections.push({runwayId:rw.id,runwayEnd,runwayNodeId,nodes:route.nodes,distanceM:route.distanceM});
    }catch{}
   }
   if(!connections.length)throw Error("No directed runway-to-arrival-access route");
   result.push({standId,label:s.name,standCode:s.maxCode,position,heading:s.headingTrue,arrivalNodeId:anchor,arrivalPoints:points,connections,operational:false});
  }catch(e){excluded.push({standId,reason:String(e?.message||e)});}
 }
 return {airportId:pack.airportId,icao:pack.code,modelId,status:result.length?"arrival-candidates-ready":"arrival-candidates-blocked",candidates:result,excluded,operational:false,productionReady:false};
}
