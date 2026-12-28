import {measurePerformance,countPerformance} from "./performanceDiagnostics.js";
// POE-06 Ground Taxi-in I: actual mapped release to compatible stand,
// shared live Ground protection and stable stand allocation. Game only.
import {bearing,distance} from "./runwayPlanning.js";
import {validateStand} from "./gatePlanning.js";
import {xpArrivalStandAdmitted,arrivalHandoffBlockedEdges} from "./xplanePoeArrival.js";
import {standRoutingSource} from "./standLeadIn.js";
import {airportPreference} from "./airportPreferences.js";
import {operatingTaxiOptions,mergeOperatingTaxiOptions} from "./airportOperatingProfiles.js";
import {computeTaxiRoute,computeTaxiRouteFromArrivalRelease,taxiPreferenceOptions} from "./taxiRouting.js";
import {liveGroundPath,livePose,liveShape,liveRunwayLimit,liveShapesConflict,joinLiveGroundPaths,liveGroundCanContinue,liveStoppingShapes} from "./liveAircraftGround.js";
import {exitGroundPath,exitPathProgress,exitPose} from "./progressiveRunwayExit.js";
import {taxiRouteInfo} from "./groundTraffic.js";
import {arrivalStandPool} from "./progressiveArrivalStand.js";
import {forwardRecoveryAnchor} from "./progressiveGround.js";
import {crossingPlan} from "./progressiveRunwayCrossing.js";
const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((b-a+540)%360-180),point=n=>({lat:n.lat,lng:n.lon});
export const TAXI_IN_RETRY_MS=30000;
export function taxiInLimit(path,barriers,origin,from=0){
 const l=liveRunwayLimit(path,barriers,origin,null,from);
 return l.kind==="runway entry not verified"&&Math.abs(l.distance-path.length)<1e-6?{distance:path.length,kind:"on-block"}:l;
}
// A reachable graph path is not necessarily a fully admissible physical taxi
// path. Reuse Tower's exact geometric crossing rules before accepting the
// stand. This is a geometry probe only: live owners, traffic and clearance
// are still checked when the aircraft actually reaches each holding point.
export function verifiedTaxiInLimit(path,barriers,origin,from=0){
 const initial=taxiInLimit(path,barriers,origin,from);
 let limit=initial;
 for(let crossings=0;limit.kind==="runway crossing required";crossings++){
  if(crossings>=12)return null;
  const grant=crossingPlan(path,{s:limit.distance,v:0,kind:limit.kind,complete:true},barriers,origin,null);
  if(!grant||grant.end<=limit.distance)return null;
  limit=taxiInLimit(path,barriers,origin,grant.end);
 }
 return limit.kind==="on-block"?initial:null;
}
function releaseNode(data,e,pose){
 if(!e||!pose||pose.airborne||pose.groundSpeedKt>.001)return null;
 const n=data.graph.nodes[e.releaseNodeId];
 if(n&&metres(point(n),pose)<.1)return e.releaseNodeId;
 // Compatibility for earlier checkpoints: only a unique exact mapped endpoint.
 const matches=Object.entries(data.graph.nodes).filter(([id,n])=>metres(point(n),pose)<.01).map(([id])=>Number(id));
 return matches.length===1?matches[0]:null;
}
function planToStand(ctx,tail,g,stand,origin,barriers,release,extraBlocked=[],maxTaxiSpeedKt=null,rollingJoin=false){
 const data=ctx.data,e=g.landing.exit,runway=g.landing.plan,pose=g.pose,source=standRoutingSource(data,stand,"arrival");
 const access=stand.driveThrough?stand.arrivalAccessPath:stand.accessPath,anchor=stand.driveThrough?stand.arrivalNodeId:stand.nodeId;
 if(!access?.length||!data.graph.nodes[anchor]||metres(point(data.graph.nodes[anchor]),access.at(-1))>.2)return null;
 const request={direction:"arrival",modelId:tail.modelId,runwayId:e.runwayId,runwayEnd:runway.ident,runwayNodeId:e.node,standId:stand.id,routeId:g.landing.routeId};
 const options=mergeOperatingTaxiOptions(taxiPreferenceOptions(airportPreference(ctx.profile,origin.id).taxiRoutes||[],request),operatingTaxiOptions(ctx.profile,origin.id,"arrival",runway,stand.id,tail.modelId));
 const blockedEdges=new Set([...extraBlocked,...data.graph.edges.filter(x=>x.kind==="runway").flatMap(x=>[x.from+":"+x.to,x.to+":"+x.from])]);
 // A stationary legacy release must continue the actual tangent.
 // A rolling continuation may instead round the exit/taxiway junction.
 // Native staging checks the incoming direction at the stand anchor.
 // Apply that same constraint during the actual graph search, rather
 // than let a shortest path with an invalid terminal join hide a valid
 // alternative. Geometry and actual clearance still decide acceptance.
 if(data.source==="x-plane-apt.dat"&&access.length>1)for(const edge of arrivalHandoffBlockedEdges(source,anchor,bearing(access.at(-1),access.at(-2))))blockedEdges.add(edge);
 const maxEntryTurn=rollingJoin?105:5;
 for(const x of data.graph.edges){
  const next=x.from===release?x.to:x.to===release?x.from:null;
  if(next!=null&&data.graph.nodes[next]&&turn(pose.heading,bearing(pose,point(data.graph.nodes[next])))>maxEntryTurn)blockedEdges.add(release+":"+next);
 }
 const assemble=(nodes,option,info)=>{
  if(nodes[0]!==release||nodes.at(-1)!==anchor||new Set(nodes).size!==nodes.length)return null;
  const points=[{lat:pose.lat,lng:pose.lng},...nodes.slice(1).map(n=>point(data.graph.nodes[n])),...access.slice(0,-1).reverse()];
  if(points.length<2||metres(points[0],points[1])<1||turn(pose.heading,bearing(points[0],points[1]))>maxEntryTurn)return null;
  const path=liveGroundPath(points,tail.modelId,option.speedKt,false,false,maxTaxiSpeedKt),end=livePose(path,path.length);
  if(metres(end,stand.position)>.1||turn(end.heading,stand.heading)>5)return null;
  if(liveShapesConflict([liveShape(end,tail.modelId,origin)],barriers.map(b=>b.shape)))return null;
  const limit=verifiedTaxiInLimit(path,barriers,origin);
  if(!limit||limit.distance<.1)return null;
  return {stand,points,speedKt:option.speedKt,...(maxTaxiSpeedKt!=null?{maxTaxiSpeedKt}:{}),route:info,releaseNodeId:release,runwayEnd:runway.ident,limit,path,initialPose:{...pose}};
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
   const blockedNodeIds=[...new Set((e.chain||[]).slice(0,-1))].filter(n=>n!==release&&n!==anchor);
   // Taxiway crossings can share runway nodes. They are permitted only on
   // mapped taxiway edges; actual traversal requires separate Tower clearance.
   const avoidBacktrack=blockedNodeIds;
   const full=release===anchor?{nodes:[release],edges:[],distanceM:0}:computeTaxiRouteFromArrivalRelease(source,{...request,speedKt,wayIds,blockedEdges,blockedNodeIds:avoidBacktrack},release);
   const info={...taxiRouteInfo(full,{...option,mode:"network",wayIds},options[0],data),...(options[0].rank>0?{status:"release-alternative"}:{})};
   const result=assemble(full.nodes,option,info);if(result)return result;
  }catch{}
 }
 return null;
}
// Read-only fixed-stand test: reuse actual release and taxi geometry, without claiming a stand or changing a lifecycle.
export function previewTaxiInToStand(ctx,modelId,stand,g,barriers){
 const release=releaseNode(ctx.data,g.landing.exit,g.pose);if(release==null)return null;
 try{return planToStand(ctx,{modelId},g,validateStand(stand,{allowXpArrival:xpArrivalStandAdmitted(ctx,stand,modelId)}),ctx.profile.homebase,barriers,release);}catch{return null;}
}
export function prepareProgressiveTaxiIn(...args){
 countPerformance("poe-arrival-taxi-in-attempts");
 return measurePerformance("poe-detail-arrival-taxi-in-plan",()=>prepareProgressiveTaxiInImpl(...args));
}
function prepareProgressiveTaxiInImpl(ctx,state,tail,record,at,barriers,vehicles=[],rollingJoin=false){
 const origin=ctx.profile.homebase,g=record.groundPreview;
 if(tail.phase!=="Taxi-in"||tail.airportId!==origin.id||g?.landing?.stage!=="Vacated"||!ctx.data?.graph?.nodes)return null;
 const release=releaseNode(ctx.data,g.landing.exit,g.pose);if(release==null)return null;
 const pool=arrivalStandPool(ctx,state,tail,record,at,barriers,vehicles,g.landing.plan);
 if(!pool)return null;
 let remaining=pool.remaining;
 const reserved=record.arrivalStand?.status==="Reserved"?record.arrivalStand.stand?.id:null;
 for(let attempts=0;remaining.length&&attempts<32;attempts++){
  // Try the existing reservation first, but through the same compatibility,
  // occupancy and actual forward-route checks as every alternative.
  const preferred=reserved?pool.pick(remaining.filter(s=>s.id===reserved)):null;
  const stand=preferred??pool.pick(remaining);
  if(!stand)break;
  remaining=remaining.filter(s=>s.id!==stand.id);
  try{
   const candidate=validateStand(stand,{allowXpArrival:xpArrivalStandAdmitted(ctx,stand,tail.modelId)});
   const plan=planToStand(ctx,tail,g,candidate,origin,barriers,release,[],ctx.profile.fleet?.find(a=>a.id===tail.id)?.maxTaxiSpeedKt??null,rollingJoin);if(plan)return plan;
  }catch{}
 }
 return null;
}

// Plan a moving handoff while the aircraft is already physically clear.
// The virtual endpoint is used solely for route search, never as a new
// actual pose. The joined path is admitted from the exact current progress.
export function prepareRollingTaxiIn(...args){
 countPerformance("poe-arrival-rolling-handoff-attempts");
 return measurePerformance("poe-detail-arrival-rolling-handoff",()=>prepareRollingTaxiInImpl(...args));
}
function prepareRollingTaxiInImpl(ctx,state,tail,record,at,barriers,vehicles=[],owners=[]){
 const g=record.groundPreview,l=g?.landing,e=l?.exit,origin=ctx.profile.homebase;
 const fail=reason=>{if(ctx.xpStagingArrival||ctx.xpStagingArrivals||ctx.xpStagingCases)g.rollingTaxiInReason=reason;return null;};
 if(tail.phase!=="Taxi-in"||l?.stage!=="Runway clear"||!e?.path)return null;
 const prefix=exitGroundPath(e),motion=g.motion?.kind==="exit ground"?g.motion:null;
 const s=motion?.s??exitPathProgress(e,l.lastAt-(e.startedAt??l.touchdownAt)),v=g.pose.groundSpeedKt*.514444;
 if(!Number.isFinite(s)||s>=prefix.length-1e-6||v<0)return fail("Exit prefix already completed or invalid");
 const releasePose={...livePose(prefix,prefix.length,0),altitudeFt:l.plan.fieldFt,aglFt:0,airborne:false};
 const seed={...record,groundPreview:{...g,pose:releasePose,landing:{...l,stage:"Vacated"}}};
 const plan=prepareProgressiveTaxiIn(ctx,state,tail,seed,at,barriers,vehicles,true);
 if(!plan)return fail("No verified onward route at exit endpoint");
 const path=joinLiveGroundPaths(prefix,plan.path);
 if(!path||s>path.unchangedUntilM+1e-6)return fail(!path?"Exit and taxi geometry cannot be joined":"Aircraft already past safe rounding start");
 const projected=livePose(path,s,v);
 if(metres(projected,g.pose)>.1||turn(projected.heading,g.pose.heading)>.5)return fail("Joined path does not preserve current pose");
 const limit=verifiedTaxiInLimit(path,barriers,origin,s);
 if(!limit||!liveGroundCanContinue(path,s,v,limit.distance))return fail(!limit?"Joined path lacks verified runway clearance":"Insufficient braking distance at current speed");
 const envelope=liveStoppingShapes({id:tail.id,modelId:tail.modelId,pose:g.pose,path,s,v,end:limit.distance},origin);
 if(vehicles.some(o=>o.id!==tail.id&&liveShapesConflict(envelope,liveStoppingShapes(o,origin)))||owners.some(o=>o.id!==tail.id&&liveShapesConflict(envelope,o.shapes??[])))return fail("Ground or Tower envelope conflict");
 delete g.rollingTaxiInReason;
 return {...plan,path,limit,exitPrefix:true,initialPose:{...g.pose},motionStart:{s,v}};
}

// Read-only lookahead from a verified candidate release point. Reuse exactly
// the same directed taxi-in geometry and preference policy as Ground.
export function predictedArrivalTaxiPlan(...args){
 countPerformance("poe-arrival-taxi-lookahead-attempts");
 return measurePerformance("poe-detail-arrival-taxi-lookahead",()=>predictedArrivalTaxiPlanImpl(...args));
}
function predictedArrivalTaxiPlanImpl(ctx,tail,record,exit,releasePose,barriers,stand=record.arrivalStand?.status==="Reserved"?record.arrivalStand.stand:null){
 if(!stand)return null;
 const g={...record.groundPreview,pose:releasePose,landing:{...record.groundPreview.landing,exit}};
 try{
  if(releaseNode(ctx.data,exit,releasePose)!==exit.releaseNodeId)return null;
  const candidate=validateStand(stand,{allowXpArrival:xpArrivalStandAdmitted(ctx,stand,tail.modelId)});
  const origin=ctx.profile.homebase,max=ctx.profile.fleet?.find(a=>a.id===tail.id)?.maxTaxiSpeedKt??null;
  const path=planToStand(ctx,tail,g,candidate,origin,barriers,exit.releaseNodeId,[],max);
  if(path)return {...path,handoff:"stopped",distanceM:path.path.length};
  // A stopped aircraft cannot pivot into a new heading. Forecast a
  // rounded rolling join only if it can begin before the seam, after the
  // full protected runway exit is clear, and at the actual predicted speed.
  if(!exit.path||!Number.isFinite(exit.clearMs)||exit.clearMs>=exit.durationMs)return null;
  const rolling=planToStand(ctx,tail,g,candidate,origin,barriers,exit.releaseNodeId,[],max,true);
  if(!rolling)return null;
  const prefix=exitGroundPath(exit),joined=joinLiveGroundPaths(prefix,rolling.path);
  const s=exitPathProgress(exit,exit.clearMs),pose=exitPose(exit,exit.clearMs,g.landing.plan.fieldFt),v=pose.groundSpeedKt*.514444;
  if(!joined||s>joined.unchangedUntilM+1e-6||s>=prefix.length||v<0)return null;
  const projected=livePose(joined,s,v);
  if(metres(projected,pose)>.1||turn(projected.heading,pose.heading)>.5)return null;
  const limit=verifiedTaxiInLimit(joined,barriers,origin,s);
  if(!limit||!liveGroundCanContinue(joined,s,v,limit.distance))return null;
  return {...rolling,handoff:"rolling",distanceM:rolling.path.length};
 }catch{return null;}
}
export function predictedArrivalTaxiDistance(ctx,tail,record,exit,releasePose,barriers,stand){
 return predictedArrivalTaxiPlan(ctx,tail,record,exit,releasePose,barriers,stand)?.distanceM??null;
}

export function planTaxiInRecovery(ctx,tail,g,barriers,blockedEdges){
 const anchor=forwardRecoveryAnchor(ctx.data,g.taxiIn?.route?.directedEdges,g.pose);
 if(!anchor||!blockedEdges.length)return null;
 const node=ctx.data.graph.nodes[anchor.nodeId],origin=ctx.profile.homebase;if(!node)return null;
 const seed={...g,pose:{...g.pose,lat:node.lat,lng:node.lon},landing:{...g.landing,exit:{...g.landing.exit,releaseNodeId:anchor.nodeId,chain:[anchor.nodeId]}}};
 const plan=planToStand(ctx,tail,seed,g.taxiIn.stand,origin,barriers,anchor.nodeId,blockedEdges,g.taxiIn.maxTaxiSpeedKt??null);if(!plan)return null;
 const points=[...anchor.prefix.slice(0,-1),...plan.points],path=liveGroundPath(points,tail.modelId,plan.speedKt,false,false,plan.maxTaxiSpeedKt??null),limit=verifiedTaxiInLimit(path,barriers,origin),start=livePose(path,0);
 if(!limit||metres(start,g.pose)>.001||turn(start.heading,g.pose.heading)>.1||limit.distance<10)return null;
 return {...plan,points,path,limit,initialPose:{...g.pose},route:{...plan.route,status:"traffic-alternative"}};
}
