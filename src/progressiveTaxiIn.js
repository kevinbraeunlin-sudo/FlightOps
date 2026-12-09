// POE-06 Ground Taxi-in I: actual mapped release to compatible stand,
// shared live Ground protection and stable stand allocation. Game only.
import {bearing,distance} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
import {selectStand,validateStand,standCapacitySuitable} from "./gatePlanning.js";
import {standRoutingSource} from "./standLeadIn.js";
import {airportPreference} from "./airportPreferences.js";
import {operatingTaxiOptions,mergeOperatingTaxiOptions,operatingStandIds} from "./airportOperatingProfiles.js";
import {computeTaxiRoute,computeTaxiRouteFromArrivalRelease,taxiPreferenceOptions} from "./taxiRouting.js";
import {liveGroundPath,livePose,liveShape,liveRunwayLimit,liveShapesConflict,liveStoppingShapes,liveSweep} from "./liveAircraftGround.js";
import {taxiRouteInfo} from "./groundTraffic.js";
const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((b-a+540)%360-180),point=n=>({lat:n.lat,lng:n.lon});
export const TAXI_IN_RETRY_MS=30000;
export function taxiInLimit(path,barriers,origin,from=0){
 const l=liveRunwayLimit(path,barriers,origin,null,from);
 return l.kind==="runway entry not verified"&&Math.abs(l.distance-path.length)<1e-6?{distance:path.length,kind:"on-block"}:l;
}
function releaseNode(data,e,pose){
 if(!e||!pose||pose.airborne||pose.groundSpeedKt>.001)return null;
 const n=data.graph.nodes[e.releaseNodeId];
 if(n&&metres(point(n),pose)<.1)return e.releaseNodeId;
 // Compatibility for earlier checkpoints: only a unique exact mapped endpoint.
 const matches=Object.entries(data.graph.nodes).filter(([id,n])=>metres(point(n),pose)<.01).map(([id])=>Number(id));
 return matches.length===1?matches[0]:null;
}
function planToStand(ctx,tail,g,stand,origin,barriers,release){
 const data=ctx.data,e=g.landing.exit,runway=g.landing.plan,pose=g.pose,source=standRoutingSource(data,stand,"arrival");
 const access=stand.driveThrough?stand.arrivalAccessPath:stand.accessPath,anchor=stand.driveThrough?stand.arrivalNodeId:stand.nodeId;
 if(!access?.length||!data.graph.nodes[anchor]||metres(point(data.graph.nodes[anchor]),access.at(-1))>.2)return null;
 const request={direction:"arrival",modelId:tail.modelId,runwayId:e.runwayId,runwayEnd:runway.ident,runwayNodeId:e.node,standId:stand.id,routeId:g.landing.routeId};
 const options=mergeOperatingTaxiOptions(taxiPreferenceOptions(airportPreference(ctx.profile,origin.id).taxiRoutes||[],request),operatingTaxiOptions(ctx.profile,origin.id,"arrival",runway,stand.id,tail.modelId));
 const allRunwayNodes=data.features.filter(f=>f.kind==="runway"&&!f.area).flatMap(f=>f.nodeIds||[]);
 const blockedEdges=new Set(data.graph.edges.filter(x=>x.kind==="runway").flatMap(x=>[x.from+":"+x.to,x.to+":"+x.from]));
 // At a stopped node, do not rotate in place or reverse. The first segment
 // must continue the actual final exit tangent; subsequent turns are rounded.
 for(const x of data.graph.edges){
  const next=x.from===release?x.to:x.to===release?x.from:null;
  if(next!=null&&data.graph.nodes[next]&&turn(pose.heading,bearing(pose,point(data.graph.nodes[next])))>5)blockedEdges.add(release+":"+next);
 }
 const assemble=(nodes,option,info)=>{
  if(nodes[0]!==release||nodes.at(-1)!==anchor||new Set(nodes).size!==nodes.length)return null;
  const points=[{lat:pose.lat,lng:pose.lng},...nodes.slice(1).map(n=>point(data.graph.nodes[n])),...access.slice(0,-1).reverse()];
  if(points.length<2||metres(points[0],points[1])<1||turn(pose.heading,bearing(points[0],points[1]))>5)return null;
  const path=liveGroundPath(points,tail.modelId,option.speedKt,false),end=livePose(path,path.length);
  if(metres(end,stand.position)>.1||turn(end.heading,stand.heading)>5)return null;
  if(liveShapesConflict([liveShape(end,tail.modelId,origin)],barriers.map(b=>b.shape)))return null;
  const limit=taxiInLimit(path,barriers,origin);
  if(limit.distance<.1||!["on-block","runway crossing required"].includes(limit.kind))return null;
  return {stand,points,speedKt:option.speedKt,route:info,releaseNodeId:release,runwayEnd:runway.ident,limit,path,initialPose:{...pose}};
 };
 // Prefer the actual chosen exit's full published/programmed preference if
 // its already-flown ground prefix matches. Never drive back to satisfy it.
 for(const option of options){
  if(option.rank<=0||!e.runwayId||!Array.isArray(e.chain))continue;
  try{
   const full=computeTaxiRoute(source,{...request,routeMode:option.mode,wayIds:option.wayIds,operatingNetwork:option.operatingNetwork,programmedSegment:option.programmedSegment,speedKt:option.speedKt,blockedEdges});
   if(!e.chain.every((n,i)=>full.nodes[i]===n)||full.nodes[e.chain.length-1]!==release)continue;
   const info=taxiRouteInfo(full,option,options[0],data);
   const result=assemble(full.nodes.slice(e.chain.length-1),option,info);if(result)return result;
  }catch{}
 }
 for(const option of options){
  try{
   const wayIds=[...new Set(option.operatingNetwork||option.wayIds||[])],speedKt=option.speedKt;
   const blockedNodeIds=[...new Set([...allRunwayNodes,...(e.chain||[]).slice(0,-1)])].filter(n=>n!==release&&n!==anchor);
   // Taxiway crossings can share runway nodes. They are permitted only on
   // mapped taxiway edges; actual traversal requires separate Tower clearance.
   const avoidBacktrack=blockedNodeIds.filter(n=>(e.chain||[]).slice(0,-1).includes(n));
   const full=release===anchor?{nodes:[release],edges:[],distanceM:0}:computeTaxiRouteFromArrivalRelease(source,{...request,speedKt,wayIds,blockedEdges,blockedNodeIds:avoidBacktrack},release);
   const info={...taxiRouteInfo(full,{...option,mode:"network",wayIds},options[0],data),...(options[0].rank>0?{status:"release-alternative"}:{})};
   const result=assemble(full.nodes,option,info);if(result)return result;
  }catch{}
 }
 return null;
}
export function prepareProgressiveTaxiIn(ctx,state,tail,record,at,barriers,vehicles=[]){
 const origin=ctx.profile.homebase,g=record.groundPreview;
 if(tail.phase!=="Taxi-in"||tail.airportId!==origin.id||g?.landing?.stage!=="Vacated"||!ctx.data?.graph?.nodes)return null;
 const release=releaseNode(ctx.data,g.landing.exit,g.pose);if(release==null)return null;
 const catalog=ctx.environmentAt(at).stands?.[origin.id]||[];
 if(!catalog.length||!ctx.profile.fleet?.some(t=>t.id===tail.id))return null;
 const parked=state.parkedStands??state.initialStands??{};
 const occupied=state.tails.flatMap(t=>{
  const r=state.records[t.flightKey],stand=parked[t.id];
  return t.id!==tail.id&&t.airportId===origin.id&&stand&&r?.actual.OUT==null?[{aircraftId:t.id,airportId:origin.id,stand}]:[];
 });
 const reservations=state.tails.flatMap(t=>{
  const r=state.records[t.flightKey],x=r?.groundPreview?.taxiIn;
  return t.id!==tail.id&&t.airportId===origin.id&&t.phase==="Taxi-in"&&x?.stand?[{aircraftId:t.id,airportId:origin.id,stand:x.stand,routeId:r.routeId,scheduled:r.scheduled}]:[];
 });
 const model=getAircraft(tail.modelId),otherShapes=vehicles.filter(v=>v.id!==tail.id).flatMap(v=>liveStoppingShapes(v,origin));
 // Capacity unknown is not a license to park heavy aircraft. Reuse gate policy
 // and adjacency preference, plus the same 5m live footprint as taxi traffic.
 let remaining=catalog.filter(s=>s.parkingVersion===2&&s.position&&s.accessPath?.length&&standCapacitySuitable(s,model,false));
 for(let attempts=0;remaining.length&&attempts<32;attempts++){
  const stand=selectStand(ctx.profile,origin.id,tail.id,at,remaining,occupied,reservations,[],tail.flightKey,at,record.routeId,operatingStandIds(ctx.profile,origin.id,"arrival",g.landing.plan,tail.modelId),tail.flightKey+":arrival");
  if(!stand)break;
  remaining=remaining.filter(s=>s.id!==stand.id);
  try{
   const candidate=validateStand(stand);
   if(liveShapesConflict([liveShape({...candidate.position,heading:candidate.heading},tail.modelId,origin)],otherShapes))continue;
   const plan=planToStand(ctx,tail,g,candidate,origin,barriers,release);if(plan)return plan;
  }catch{}
 }
 return null;
}
