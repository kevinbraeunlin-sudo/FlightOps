import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createXpMixedEnduranceScenario} from "../src/xpEnduranceScenario.js";
import {airportRunwayCandidates,offset,bearing} from "../src/runwayPlanning.js";
import {landingPlan,LANDING_TOUCHDOWN_M} from "../src/progressiveLanding.js";
import {casToTas} from "../src/flightPerformance.js";
import {runwayBarriers} from "../src/liveAircraftGround.js";
import {progressiveExitCandidates,exitPose} from "../src/progressiveRunwayExit.js";
import {predictedArrivalTaxiPlan} from "../src/progressiveTaxiIn.js";
import {createArrivalPlanProbe} from "../src/progressiveArrivalPlan.js";
import {computeTaxiRouteFromArrivalRelease} from "../src/taxiRouting.js";
import {standRoutingSource} from "../src/standLeadIn.js";
import {arrivalHandoffBlockedEdges} from "../src/xplanePoeArrival.js";
import {surfaceEdgeAllowed} from "../src/airportSurfacePolicy.js";
test("MMMY B789 exact F03 native rollout-to-stand continuity",()=>{
 const raw=["public/xplane-preview/MMMX.dat","public/xplane-preview/MMMY/MMMY.dat"].map(p=>fs.readFileSync(p,"utf8"));
 const f=createXpMixedEnduranceScenario(...raw),at=f.start,airport=f.scenario.mappedAirports[1],data=f.ctx.groundByAirport[airport.id],ctx={...f.ctx,data,profile:{...f.ctx.profile,homebase:airport}};
 const stand=ctx.environmentAt(at).stands[airport.id].find(s=>s.id==="xp-stand/13");
 assert.ok(stand);assert.equal(stand.label,"F03");
 const modelId="787-9",tail={id:2,modelId},record={routeId:5,destinationId:airport.id,actual:{},groundPreview:{}},barriers=runwayBarriers(data,airport);
 const runways=airportRunwayCandidates(airport,290,"arrival",ctx.environmentAt(at),ctx.profile,modelId),source=standRoutingSource(data,stand,"arrival"),point=n=>({lat:n.lat,lng:n.lon}),nodes=data.graph.nodes,turn=(a,b)=>Math.abs((a-b+540)%360-180);
 const report=[];
 for(const runway of runways){
  const plan=landingPlan({runway,destinationId:airport.id,fieldFt:airport.elevationFt},modelId,airport,barriers,"Dry");
  if(!plan){report.push({runway:runway.ident,reason:"landing plan unavailable"});continue;}
  const pose={...offset(plan.threshold,plan.heading,LANDING_TOUCHDOWN_M/1852),heading:plan.heading,groundSpeedKt:casToTas(plan.vappIasKt,plan.fieldFt),altitudeFt:plan.fieldFt,aglFt:0,airborne:false},landing={plan,modelId,routeId:5,stage:"Landing roll",touchdownAt:at,lastAt:at};
  const seed={...record,groundPreview:{pose,landing}};
  for(const e of progressiveExitCandidates(data,airport,barriers,landing,pose,[],[],tail.id,"Normal",0,null,true)){
   const release=exitPose(e,e.durationMs,plan.fieldFt),anchor=stand.nodeId,request={direction:"arrival",modelId,runwayId:e.runwayId,runwayEnd:runway.ident,runwayNodeId:e.node,standId:stand.id,speedKt:22.5,wayIds:[],blockedNodeIds:e.chain.slice(0,-1).filter(n=>n!==anchor)};
   const base=new Set([...data.graph.edges.filter(x=>x.kind==="runway").flatMap(x=>[x.from+":"+x.to,x.to+":"+x.from]),...arrivalHandoffBlockedEdges(source,anchor,bearing(stand.accessPath.at(-1),stand.accessPath.at(-2)))]);
   const neighbors=data.graph.edges.filter(x=>x.from===e.releaseNodeId||x.to===e.releaseNodeId).map(x=>{const to=x.from===e.releaseNodeId?x.to:x.from;return {to,ref:x.ref,code:data.features.find(f=>f.id===x.wayId)?.xpMaxCode,turn:turn(release.heading,bearing(release,point(nodes[to]))),allowed:surfaceEdgeAllowed(data,{...x,from:e.releaseNodeId,to},modelId)}});
   const search=max=>{const blocked=new Set(base);for(const n of neighbors)if(n.turn>max)blocked.add(e.releaseNodeId+":"+n.to);try{const p=computeTaxiRouteFromArrivalRelease(source,{...request,blockedEdges:blocked},e.releaseNodeId);return {nodes:p.nodes,distanceM:p.distanceM};}catch(err){return {error:err.message};}};
   const route=predictedArrivalTaxiPlan(ctx,tail,seed,e,release,barriers,stand);
   report.push({runway:runway.ident,exit:e.exitRef,release:e.releaseNodeId,chain:e.chain,heading:release.heading,neighbors,stopped:search(5),rolling:search(105),physical:route?{handoff:route.handoff,distanceM:route.distanceM}:null});
  }
 }
 console.log("F03_EXIT_CONTINUITY "+JSON.stringify(report));
 const plan=createArrivalPlanProbe(ctx,tail,record,at,barriers,runways)(stand);
 assert.ok(plan,"Original F03 must have a verified normal-braking exit-to-stand path");
 assert.equal(plan.standId,stand.id);assert.ok(plan.taxiDistanceM>0);
 console.log("F03_VERIFIED "+JSON.stringify({runway:plan.runwayEnd,exit:plan.exitRef,release:plan.releaseNodeId,chain:plan.exitChain,distanceM:plan.taxiDistanceM,handoff:plan.handoff}));
});
