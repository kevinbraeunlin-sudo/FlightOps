// POE-03: mapped pushback and release-pose route planning, simulation only.
// The initial forward route is a feasibility probe, never a clearance or a
// committed taxi trajectory. AFC/Tower will grant movement in subsequent stages.
import {planGroundDeparture,planGroundDepartureFromRelease} from "./groundMovement.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {airportRunwayCandidates,bearing,distance} from "./runwayPlanning.js";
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
function runwayChoices(ctx,route,modelId,at){
 return airportRunwayCandidates(route.origin,bearing(route.origin,route.destination),"departure",ctx.environmentAt(at),ctx.profile,modelId);
}
export function prepareProgressiveGround(ctx,route,modelId,stand,at){
 const data=ctx.data;
 if(!stand?.position||stand.parkingVersion!==2||!stand.accessPath?.length)return {stage:"Blocked",reason:"No verified mapped stand"};
 for(const runway of runwayChoices(ctx,route,modelId,at)){
  const probe=planGroundDeparture(data,ctx.profile,route.origin.id,modelId,stand,runway,null,route.id,[],at,1,false);
  const g=probe?.ground;if(g?.version!==4||!g.departure)continue;
  if(g.departure.mode==="rollout"){
   // Forward-only stand: route is selected from its parked pose; no OUT yet.
   return {stage:"Taxi route ready",mode:"rollout",stand,runwayEnd:runway.ident,routeComputedAt:at,pose:{...stand.position,heading:stand.heading,groundSpeedKt:0},taxi:{points:g.points,distanceM:probe.path.distanceM,runwayNodeId:probe.runwayNodeId,runwayEnd:runway.ident,speedKt:g.speedKt,route:g.taxiRoute}};
  }
  const reverse=g.departure.reverse,plan=buildSmoothGroundPlan(reverse,g.speedKt,modelId,false,"reverse");
  const start=smoothGroundPosition(plan,0),end=smoothGroundPosition(plan,plan.durationMs+1),release=releaseAnchor(data,reverse,end);
  if(!release||metres(start,stand.position)>.1||turn(start.heading,stand.heading)>5)continue;
  return {stage:"Pushback",mode:"pushback",stand,runwayEnd:runway.ident,startedAt:at,endsAt:at+plan.durationMs,reverse,speedKt:g.speedKt,modelId};
 }
 return {stage:"Blocked",stand,reason:"No valid mapped pushback or forward exit"};
}
export function groundPreviewPose(g,at){
 if(!g)return null;
 if(g.live||g.stage!=="Pushback")return g.pose||null;
 const plan=buildSmoothGroundPlan(g.reverse,g.speedKt,g.modelId,false,"reverse");
 return smoothGroundPosition(plan,Math.max(0,at-g.startedAt));
}
export function finishProgressivePushback(ctx,route,modelId,g,at){
 if(g?.stage!=="Pushback"||at!==g.endsAt)throw Error("Pushback not completed");
 return completeProgressivePushback(ctx,route,modelId,g,at,groundPreviewPose(g,at));
}
export function completeProgressivePushback(ctx,route,modelId,g,at,pose){
 const release=releaseAnchor(ctx.data,g.reverse,pose);
 const base={...g,pose,release,routeComputedAt:at,stage:"Blocked"};
 if(!release)return {...base,reason:"No verified release anchor"};
 // Re-evaluate current runway flow and taxi preferences after the actual stop.
 for(const runway of runwayChoices(ctx,route,modelId,at)){
  const next=planGroundDepartureFromRelease(ctx.data,ctx.profile,route.origin.id,modelId,g.stand,runway,route.id,release);
  if(!next)continue;
  return {...base,stage:"Taxi route ready",taxi:{points:next.ground.points,distanceM:next.path.distanceM,runwayNodeId:next.runwayNodeId,runwayEnd:runway.ident,speedKt:next.ground.speedKt,route:next.ground.taxiRoute}};
 }
 return {...base,reason:"No valid taxi route from actual release pose"};
}
