// POE-03: mapped pushback and release-pose route planning, simulation only.
// The initial forward route is a feasibility probe, never a clearance or a
// committed taxi trajectory. AFC/Tower will grant movement in subsequent stages.
import {planGroundDeparture,planGroundDepartureFromRelease,planGroundDepartureVerified} from "./groundMovement.js";
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from "./liveAircraftGround.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {airportRunwaySelection,bearing,distance} from "./runwayPlanning.js";
import {requiredDepartureTow} from "./airportSurfacePolicy.js";
import {airportPreference} from "./airportPreferences.js";
import {standTypeCompatibility} from "./gatePlanning.js";
import {prepareXpPoeGround,completeXpPoePushback,planXpPoeRecovery} from "./xplanePoeGround.js";
const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((a-b+540)%360-180);
const point=n=>({lat:n.lat,lng:n.lon});
const coord=p=>({lat:p.lat,lng:p.lng});
const twoWay=e=>["taxiway","taxilane"].includes(e.kind)&&["","no","0","false"].includes(String(e.oneway||"").toLowerCase());
export function releaseAnchor(data,reverse,pose){
 if(!Array.isArray(reverse)||reverse.length<2||!pose||pose.groundSpeedKt>.02||metres(pose,reverse.at(-1))>.1)return null;
 const nodes=data.graph.nodes,at=coord(reverse.at(-1)),before=reverse.at(-2);
 const exact=Object.entries(nodes).filter(([id,n])=>metres(point(n),at)<.1);
 if(exact.length===1)return {nodeId:Number(exact[0][0]),prefix:[at],heading:pose.heading};
 if(exact.length>1)return null;
 const anchors=Object.entries(nodes).filter(([id,n])=>metres(point(n),before)<.1);
 for(const [id,n] of anchors){
  const nodeId=Number(id),anchor=point(n);
  if(turn(pose.heading,bearing(at,anchor))>2)continue;
  const onMappedEdge=data.graph.edges.some(e=>{
   if(!twoWay(e))return false;
   const other=e.from===nodeId?e.to:e.to===nodeId?e.from:null;if(other==null||!nodes[other])return false;
   const b=point(nodes[other]);return Math.abs(metres(anchor,at)+metres(at,b)-metres(anchor,b))<.1&&metres(anchor,at)<=metres(anchor,b);
  });
  if(onMappedEdge)return {nodeId,prefix:[at,anchor],heading:pose.heading};
 }
 return null;
}
// POE departure selection: configured permissions and aircraft restrictions
// first, then compare verified taxi distances and departure track alignment.
// Same-number parallel ends use the same nominal heading, so taxi distance
// alone decides between them (no tiny bearing/length ranking bias).
const trackMetresPerDegree=35;
const routeMetres=points=>points.slice(1).reduce((sum,p,i)=>sum+metres(points[i],p),0);
export function departureRunwayScore(runway,track,taxiM,pushbackM=0){
 const heading=Number(runway.ident.slice(0,2))*10%360;
 return taxiM+pushbackM*2+trackMetresPerDegree*turn(heading,track);
}
function runwayChoices(ctx,route,modelId,at){
 const track=bearing(route.origin,route.destination),selection=airportRunwaySelection(route.origin,track,"departure",ctx.environmentAt(at),ctx.profile,modelId);
 const ranked=selection.runways,reference=ranked[0];
 if(!reference)return [];
 // Explicit flow permission is authoritative. Without a configured flow,
 // keep the wind-favoured directions and the special EDDF departure 18
 // when within the provisional game wind limits. No opposite-flow shortcut.
 const code=route.origin.icao||route.origin.ident;
 return ranked.filter(r=>{
  if(r.headwindKt!=null&&r.headwindKt< -10||r.crosswindKt!=null&&Math.abs(r.crosswindKt)>25)return false;
  if(selection.restricted||!reference.wind||reference.wind.speedKt<=3)return true;
  return turn(r.heading,reference.heading)<=35||code==="EDDF"&&r.ident==="18";
 });
}
// Costs are game estimates in metres-equivalent: roughly 90s of taxi
// time per queued departure, plus a small penalty per occupied entry.
export function departureQueuePenalty(load,runway,node){
 return 900*(load?.runways?.[runway]??0)+350*(load?.entries?.[runway+":"+node]??0);
}
function pickDeparture(options,route,load){
 const track=bearing(route.origin,route.destination);
 const score=a=>departureRunwayScore(a.runway,track,a.effectiveTaxiM??a.taxiM,a.pushbackM)+departureQueuePenalty(load,a.runway.ident,a.node);
 const ordered=options.sort((a,b)=>score(a)-score(b)||a.rank-b.rank||a.node-b.node);
 const chosen=ordered[0];
 return chosen?{...chosen.result,departureSelection:{runway:chosen.runway.ident,node:chosen.node,candidates:ordered.map(a=>({runway:a.runway.ident,node:a.node,taxiM:Math.round(a.taxiM),score:Math.round(score(a))}))}}:null;
}
function variants(probe){
 if(!probe)return [];
 // Explicit programmed routes remain higher priority within each runway.
 // Never invent an entry or use an unverified graph path.
 return [probe,...(probe.alternatives??[])].filter(a=>a.fixedRank===probe.fixedRank&&a.corridorRank===probe.corridorRank);
}
// Recover a stale parked lead-in only when the current catalogue identifies
// the same physical stop and nose heading. No relocation, inferred link,
// X-Plane-to-OSM substitution or capacity override.
export function refreshParkedDepartureStand(parked,current,data){
 if(!parked?.position||!current?.position||parked.id!==current.id||parked.label!==current.label||parked.parkingVersion!==2||current.parkingVersion!==2||parked.driveThrough||current.driveThrough||!current.accessPath?.length||current.accessPath.length<2||!Number.isFinite(parked.heading)||!Number.isFinite(current.heading)||metres(parked.position,current.position)>.1||turn(parked.heading,current.heading)>2)return null;
 const n=data?.graph?.nodes?.[current.nodeId],points=current.accessPath;
 if(!n||metres(points[0],parked.position)>.1||metres(points.at(-1),point(n))>.1||!data.graph.positions?.some(p=>p.featureId===current.id&&p.connectedNodeIds?.includes(current.nodeId)))return null;
 if(JSON.stringify([parked.nodeId,parked.accessPath])===JSON.stringify([current.nodeId,current.accessPath]))return null;
 return {...current,position:{...parked.position},heading:parked.heading};
}
export function prepareProgressiveGround(ctx,route,modelId,stand,at,load=null){
 const first=prepareGroundAtStand(ctx,route,modelId,stand,at,load);
 if(first.reason!=="No valid mapped pushback or forward exit"||ctx.data?.source==="x-plane-apt.dat")return first;
 const current=ctx.environmentAt(at).stands?.[route.origin.id]?.find(s=>s.id===stand?.id);
 if(current&&!standTypeCompatibility(ctx.profile,route.origin.id,modelId,current,true).ok)return {...first,reason:"Current stand incompatible with aircraft",stand};
 const refreshed=refreshParkedDepartureStand(stand,current,ctx.data);
 if(!refreshed)return first;
 const retry=prepareGroundAtStand(ctx,route,modelId,refreshed,at,load);
 return retry.stage==="Blocked"?first:retry;
}
// Exact legacy Gate 67 only. No cross-source stand equivalence or new
// geometry; retain the normal attempt and all existing graph constraints.
export function legacyGate67RecoveryEligible(data,route,modelId,stand){
 return data?.source!=="x-plane-apt.dat"&&String(route?.origin?.icao||route?.origin?.ident).toUpperCase()==="MMMX"&&modelId==="787-9"&&stand?.id==="way/514065005"&&stand.label==="67"&&data?.features?.some(f=>f.id===stand.id&&f.kind==="parking_position"&&f.ref==="67")&&!!stand.position;
}
export function verifiedDepartureHandoff(data,origin,modelId,stand,runway,probe,barriers){
 const g=probe?.ground;if(g?.version!==4||!g.departure||!barriers.length)return false;
 try{
  const taxi=liveGroundPath(g.points,modelId,g.speedKt),first=livePose(taxi,0);
  const limit=liveRunwayLimit(taxi,barriers,origin,runway.ident);
  if(!["holding point","runway crossing required"].includes(limit.kind)||limit.distance<.1)return false;
  if(g.departure.mode==="rollout")return metres(first,stand.position)<=.1&&turn(first.heading,stand.heading)<=5;
  if(g.departure.mode!=="pushback")return false;
  const reverse=g.departure.reverse,push=liveGroundPath(reverse,modelId,g.speedKt,true),start=livePose(push,0),end=livePose(push,push.length);
  const pushLimit=liveRunwayLimit(push,barriers,origin,null,0,true);
  return pushLimit.kind==="pushback complete"&&pushLimit.distance===push.length&&metres(start,stand.position)<=.1&&turn(start.heading,stand.heading)<=5&&metres(end,first)<=.1&&turn(end.heading,first.heading)<=2&&!!releaseAnchor(data,reverse,end);
 }catch{return false;}
}
function prepareGroundAtStand(ctx,route,modelId,stand,at,load=null){
 const data=ctx.data;
 if(requiredDepartureTow(route.origin,stand,modelId))return {stage:"Blocked",stand,reason:"Published special towing procedure required before self-taxi; verified release point not configured"};
 if(data?.source==="x-plane-apt.dat")return prepareXpPoeGround(ctx,route,modelId,stand,at,runwayChoices(ctx,route,modelId,at));
 if(!stand?.position||stand.parkingVersion!==2||!stand.accessPath?.length)return {stage:"Blocked",reason:"No verified mapped stand"};
 const options=[],runways=runwayChoices(ctx,route,modelId,at);
 const legacyRecovery=legacyGate67RecoveryEligible(data,route,modelId,stand),failedMemo=legacyRecovery?ctx.failedDepartureMemo:null;
 const collect=(best,rank,runway)=>{

  for(const probe of variants(best)){
  const g=probe?.ground;if(g?.version!==4||!g.departure)continue;
  const taxiM=routeMetres(g.points),effectiveTaxiM=probe.path.smartRouting?Math.max(taxiM,probe.path.routingCost):taxiM;
  if(g.departure.mode==="rollout"){
   options.push({rank,runway,node:probe.runwayNodeId,taxiM,effectiveTaxiM,pushbackM:0,result:{stage:"Taxi route ready",mode:"rollout",stand,runwayEnd:runway.ident,routeComputedAt:at,pose:{...stand.position,heading:stand.heading,groundSpeedKt:0},taxi:{points:g.points,distanceM:probe.path.distanceM,runwayNodeId:probe.runwayNodeId,runwayEnd:runway.ident,speedKt:g.speedKt,route:g.taxiRoute}}});
   continue;
  }
  const reverse=g.departure.reverse,plan=buildSmoothGroundPlan(reverse,g.speedKt,modelId,false,"reverse");
  const start=smoothGroundPosition(plan,0),end=smoothGroundPosition(plan,plan.durationMs+1),release=releaseAnchor(data,reverse,end);
  if(!release||metres(start,stand.position)>.1||turn(start.heading,stand.heading)>5)continue;
  options.push({rank,runway,node:probe.runwayNodeId,taxiM,effectiveTaxiM,pushbackM:routeMetres(reverse),result:{stage:"Pushback",mode:"pushback",stand,runwayEnd:runway.ident,startedAt:at,endsAt:at+plan.durationMs,reverse,speedKt:g.speedKt,modelId}});
  }
 }
 for(const [rank,runway] of runways.entries())collect(planGroundDeparture(data,ctx.profile,route.origin.id,modelId,stand,runway,null,route.id,[],at,1,false,failedMemo),rank,runway);
 if(!options.length&&legacyRecovery){
  const barriers=runwayBarriers(data,route.origin);
  for(const [rank,runway] of runways.entries()){
   const accept=probe=>verifiedDepartureHandoff(data,route.origin,modelId,stand,runway,probe,barriers);
   const search=()=>planGroundDepartureVerified(data,ctx.profile,route.origin.id,modelId,stand,runway,route.id,accept);
   const best=failedMemo?failedMemo(data,"verified",[route.origin,modelId,stand,route.id,airportPreference(ctx.profile,route.origin.id)],runway,search):search();
   collect(best,rank,runway);
  }
 }
 return pickDeparture(options,route,load)??{stage:"Blocked",stand,reason:"No valid mapped pushback or forward exit"};
}
export function groundPreviewPose(g,at){
 if(!g)return null;
 if(g.live||g.stage!=="Pushback")return g.pose||null;
 const plan=buildSmoothGroundPlan(g.reverse,g.speedKt,g.modelId,false,"reverse");
 return smoothGroundPosition(plan,Math.max(0,at-g.startedAt));
}
export function finishProgressivePushback(ctx,route,modelId,g,at,load=null){
 if(g?.stage!=="Pushback"||at!==g.endsAt)throw Error("Pushback not completed");
 return completeProgressivePushback(ctx,route,modelId,g,at,groundPreviewPose(g,at),load);
}
export function completeProgressivePushback(ctx,route,modelId,g,at,pose,load=null){
 if(ctx.data?.source==="x-plane-apt.dat")return completeXpPoePushback(ctx,route,modelId,g,at,pose,runwayChoices(ctx,route,modelId,at));
 const release=releaseAnchor(ctx.data,g.reverse,pose);
 const base={...g,pose,release,routeComputedAt:at,stage:"Blocked"};
 if(!release)return {...base,reason:"No verified release anchor"};
 // Re-evaluate from the actual stopped release pose, not the original gate.
 const options=[];
 for(const [rank,runway] of runwayChoices(ctx,route,modelId,at).entries()){
  const best=planGroundDepartureFromRelease(ctx.data,ctx.profile,route.origin.id,modelId,g.stand,runway,route.id,release);
  for(const next of variants(best)){
  options.push({rank,runway,node:next.runwayNodeId,taxiM:routeMetres(next.ground.points),effectiveTaxiM:next.path.smartRouting?Math.max(routeMetres(next.ground.points),next.path.routingCost):undefined,pushbackM:0,result:{...base,stage:"Taxi route ready",runwayEnd:runway.ident,taxi:{points:next.ground.points,distanceM:next.path.distanceM,runwayNodeId:next.runwayNodeId,runwayEnd:runway.ident,speedKt:next.ground.speedKt,route:next.ground.taxiRoute}}});
  }
 }
 return pickDeparture(options,route,load)??{...base,reason:"No valid taxi route from actual release pose"};
}

// Only recover from a current directed mapped edge or exact mapped node.
// Never snap across an apron or synthesize an unverified connector.
export function forwardRecoveryAnchor(data,edgeIds,pose){
 if(!pose||!Number.isFinite(pose.heading)||pose.groundSpeedKt>.001||!Array.isArray(edgeIds))return null;
 const nodes=data.graph.nodes,allowed=new Set(edgeIds),valid=[];
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind)||!nodes[e.from]||!nodes[e.to])continue;
  const dir=String(e.oneway||"").toLowerCase();
  if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;
  const directions=[];
  if(dir!=="-1")directions.push([e.from,e.to]);
  if(!["yes","1","true"].includes(dir))directions.push([e.to,e.from]);
  for(const [from,to] of directions){
   if(!allowed.has(from+":"+to))continue;
   const a=point(nodes[from]),b=point(nodes[to]),da=metres(a,pose),db=metres(b,pose),length=metres(a,b);
   // Exact node, no coordinate reset beyond numerical precision.
   if(da<=.001)valid.push({nodeId:from,prefix:[a],heading:pose.heading,distance:0});
   if(db<=.001)valid.push({nodeId:to,prefix:[b],heading:pose.heading,distance:0});
   if(da>.001&&db>=1&&da+db-length<.002&&da+db>=length-.002&&turn(pose.heading,bearing(pose,b))<=2){
    // Extra perpendicular check: distance-sum alone is too permissive on long edges.
    const side=da*Math.abs(Math.sin(turn(bearing(a,pose),bearing(a,b))*Math.PI/180));
    if(side<=.02&&da<length&&db<length)valid.push({nodeId:to,prefix:[coord(pose),b],heading:pose.heading,distance:db});
   }
  }
 }
 const unique=[...new Map(valid.map(x=>[x.nodeId+":"+x.distance.toFixed(3),x])).values()].sort((a,b)=>a.distance-b.distance||a.nodeId-b.nodeId);
 if(!unique.length||unique.length>1&&Math.abs(unique[0].distance-unique[1].distance)<.001)return null;
 const {distance:prefixDistanceM,...anchor}=unique[0];return {...anchor,prefixDistanceM};
}
export function planProgressiveRecovery(ctx,route,modelId,g,at,anchor,blockedEdges){
 if(!anchor||!blockedEdges.length||!g.taxi?.runwayEnd)return null;
 const choices=runwayChoices(ctx,route,modelId,at);
 if(ctx.data?.source==="x-plane-apt.dat")return planXpPoeRecovery(ctx,route,modelId,g,at,anchor,blockedEdges,choices);
 const runway=choices.find(r=>r.ident===g.taxi.runwayEnd);
 if(!runway)return null;
 const next=planGroundDepartureFromRelease(ctx.data,ctx.profile,route.origin.id,modelId,g.stand,runway,route.id,anchor,blockedEdges);
 if(!next)return null;
 const points=next.ground.points,old=g.taxi.points;
 if(JSON.stringify(points)===JSON.stringify(old))return null;
 return {points,distanceM:next.path.distanceM,runwayNodeId:next.runwayNodeId,runwayEnd:runway.ident,speedKt:next.ground.speedKt,route:{...next.ground.taxiRoute,status:"traffic-alternative"}};
}
