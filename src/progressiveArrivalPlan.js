// Native arrival forecast only. Reuse landing, exit and taxi-in geometry;
// never create an actual pose, OOOI milestone, runway owner or clearance.
import {offset} from "./runwayPlanning.js";
import {landingPlan,LANDING_TOUCHDOWN_M} from "./progressiveLanding.js";
import {casToTas,pinnedPerformanceVersion} from "./flightPerformance.js";
import {progressiveExitCandidates,exitPose} from "./progressiveRunwayExit.js";
import {predictedArrivalTaxiPlan} from "./progressiveTaxiIn.js";
import {chooseRollout} from "./progressiveRolloutControl.js";
import {liveSweep} from "./liveAircraftGround.js";

export function createArrivalPlanProbe(ctx,tail,record,at,barriers,runways){
 const origin=ctx.profile.homebase,env=ctx.environmentAt(at),g=record.groundPreview;
 const trials=new Map();
 function candidates(runway){
  if(trials.has(runway.ident))return trials.get(runway.ident);
  const plan=landingPlan({runway,destinationId:origin.id,fieldFt:origin.elevationFt,performanceVersion:pinnedPerformanceVersion(g?.center??g?.approach)},tail.modelId,origin,barriers,env.runwayConditions?.[origin.id]??null);
  if(!plan){trials.set(runway.ident,null);return null;}
  // Nominal modeled touchdown, with explicit snapshot. Actual touchdown
  // and current traffic must be revalidated independently by Tower.
  const pose={...offset(plan.threshold,plan.heading,LANDING_TOUCHDOWN_M/1852),heading:plan.heading,groundSpeedKt:casToTas(plan.vappIasKt,plan.fieldFt),altitudeFt:plan.fieldFt,aglFt:0,airborne:false};
  const landing={plan,modelId:tail.modelId,routeId:record.routeId,stage:"Landing roll",touchdownAt:at,lastAt:at};
  const exits=progressiveExitCandidates(ctx.data,origin,barriers,landing,pose,[],[],tail.id,"Normal",0,null,true);
  const seed={...record,groundPreview:{...g,pose,landing}};
  const value={plan,pose,exits,seed};trials.set(runway.ident,value);return value;
 }
 return stand=>{
  for(const runway of runways){
   const trial=candidates(runway);if(!trial)continue;
   const paths=new Map();
   for(const e of trial.exits){
    const path=predictedArrivalTaxiPlan(ctx,tail,trial.seed,e,exitPose(e,e.durationMs,trial.plan.fieldFt),barriers,stand);
    if(path)paths.set(e,path);
   }
   const valid=trial.exits.filter(e=>paths.has(e));
   const choice=chooseRollout(valid,{waitingDepartures:[],nextArrivalAt:null,nextArrivalId:null},at,stand,e=>paths.get(e)?.distanceM??null);
   if(!choice)continue;
   const e=valid.find(x=>x.releaseNodeId===choice.exit.releaseNodeId&&x.chain.join(",")===choice.exit.chain.join(","));
   if(!e)continue;
   const path=paths.get(e);
   return {version:1,plannedAt:at,airportId:origin.id,source:ctx.data.source??null,sourceFetchedAt:ctx.data.fetchedAt??null,modelId:tail.modelId,standId:stand.id,runwayEnd:runway.ident,runway:{ident:runway.ident,threshold:runway.threshold,opposite:runway.opposite,heading:runway.heading,lengthFt:runway.lengthFt},exitNode:e.node,exitRef:e.exitRef,releaseNodeId:e.releaseNodeId,exitChain:e.chain,exitClearMs:e.clearMs,exitGroundShapes:liveSweep(e.path,0,e.path.length,origin,true),taxiDistanceM:path.distanceM,taxiPoints:path.points,directedEdges:path.route?.directedEdges??[],handoff:path.handoff,touchdown:trial.pose};
  }
  return null;
 };
}
