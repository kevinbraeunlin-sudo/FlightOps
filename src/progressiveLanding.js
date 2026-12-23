// POE-06 Tower Landing I. Provisional game-only kinematics; no operational flight use.
import {distance,bearing,offset} from "./runwayPlanning.js";
import {performanceProfile,pinnedPerformanceVersion,casToTas,tasToCas} from "./flightPerformance.js";
import {finalSpeedTarget} from "./finalSpeed.js";
import {departureHeadingError,departureTurnProfile,departureTurnRate} from "./progressiveDeparture.js";
import {finalCoordinates,stepMissedApproach} from "./progressiveApproach.js";
import {physicalRunway} from "./runwayIdentity.js";
import {getAircraft} from "./aircraft.js";
import {liveShape,liveShapesConflict,liveStoppingShapes} from "./liveAircraftGround.js";
import {exitRemainingShapes} from "./progressiveRunwayExit.js";
import {landingBrakeProfile,stoppingBrakePlan,normalStoppingBrakePlan,stoppingDistanceM,progressiveBrakeAt} from "./progressiveLandingBrake.js";
import {LANDING_DECISION_AGL_FT,FINAL_GLIDE_FT_PER_NM,MODELED_TOUCHDOWN_M} from "./finalDecision.js";
const KT=.514444,clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),norm=h=>((h%360)+360)%360;
export const LANDING_IAS_LOW_MARGIN_KT=10,LANDING_IAS_HIGH_MARGIN_KT=15;
export const LANDING_TOUCHDOWN_M=MODELED_TOUCHDOWN_M,LANDING_BRAKE_M_S2=2.5;
export const landingActive=l=>!!l&&["Final","Landing roll","Runway exit","Runway clear","Go-around"].includes(l.stage);
export const landingOwnsRunway=l=>!!l&&["Final","Landing roll","Runway exit","Awaiting runway exit","Go-around","Rollout unresolved"].includes(l.stage);
const validPose=p=>p&&[p.lat,p.lng,p.heading,p.altitudeFt,p.groundSpeedKt].every(Number.isFinite)&&p.groundSpeedKt>=0;
export function landingPlan(h,modelId,origin=null,barriers=[],condition=null){
 const performanceVersion=pinnedPerformanceVersion(h),r=h?.runway,p=performanceProfile(modelId,performanceVersion),model=getAircraft(modelId),key=physicalRunway(r?.ident);
 if(!p||!model||!key||!r?.threshold||!r.opposite||!Number.isFinite(h.fieldFt)||!Number.isFinite(r.heading)||!Number.isFinite(r.lengthFt)||h.destinationId==null)return null;
 const lengthM=Math.min(r.lengthFt*.3048,distance(r.threshold,r.opposite)*1852);
 // Reserve room for a touchdown no later than 700 m plus conservative braking from VAPP+15 kt.
 const braking=landingBrakeProfile(modelId,condition),stoppingM=stoppingDistanceM(casToTas(p.approachIAS+LANDING_IAS_HIGH_MARGIN_KT,h.fieldFt),braking);
 if(!Number.isFinite(lengthM)||lengthM<700+stoppingM+model.lengthM/2+30)return null;
 let shapes=[];
 if(origin&&origin.id===h.destinationId){
  const own=barriers.filter(b=>b.key===key);
  if(!own.length)return null;
  // Protect the entire mapped runway until a later verified exit.
  shapes=own.map(b=>b.shape);
  for(let m=0;m<=lengthM;m+=25){
   const q=liveShape({...offset(r.threshold,r.heading,m/1852),heading:r.heading},modelId,origin);
   if(!liveShapesConflict([{...q,halfLength:.1,halfWidth:.1}],shapes))return null;
  }
 }
 return {performanceVersion,key,airportId:h.destinationId,ident:r.ident,heading:r.heading,threshold:{...r.threshold},opposite:{...r.opposite},lengthM,operatingFlow:r.operatingFlow??null,fieldFt:h.fieldFt,vappIasKt:p.approachIAS,braking,stoppingM,shapes,fullShapes:shapes};
}
export function landingOwners(state,airportId=null,origin=null,records=Object.values(state.records)){
 return records.flatMap(r=>{
  const l=r.groundPreview?.landing,a=r.groundPreview?.approach,pose=r.groundPreview?.pose;
  if(!l&&a?.stage==="Go-around"&&pose?.airborne&&(airportId==null||a.destinationId===airportId)&&-finalCoordinates(a.runway,pose).alongNm<distance(a.runway.threshold,a.runway.opposite)+.1){
   return [{id:r.aircraftId,key:physicalRunway(a.runway.ident),ident:a.runway.ident,airportId:a.destinationId,stage:"Go-around",shapes:[],fullShapes:[],grantedAt:a.goAroundAt}];
  }
  if(l?.stage==="Go-around"&&pose?.airborne&&-finalCoordinates(l.plan,pose).alongNm>=distance(l.plan.threshold,l.plan.opposite)+.1)return [];
  const clear=l?.stage==="Runway clear"&&origin&&origin.id===l.plan.airportId;
  if(!landingOwnsRunway(l)&&!clear||airportId!=null&&l.plan.airportId!==airportId)return [];
  const exit=l.exit,verified=!!(exit&&origin&&origin.id===l.plan.airportId&&(l.stage==="Landing roll"||l.stage==="Runway exit"));
  const elapsed=l.lastAt-(exit?.startedAt??l.touchdownAt);
  if(clear){
   // Modern runway-clear arrivals are ordinary Ground vehicles. Legacy
   // fixed trajectories keep their remaining local protection until handoff.
   if(r.groundPreview.motion?.kind==="exit ground")return [];
   const shapes=exitRemainingShapes(exit,pose,elapsed,origin);return [{id:r.aircraftId,...l.plan,key:null,stage:"Exit corridor",shapes,fullShapes:shapes,grantedAt:l.grantedAt}];
  }
  // Legacy plans lacked keyed protection: keep their conservative reservation.
  const protections=(exit?.crossingProtection??[]).filter(p=>exit.crossingReleasedAt?.[p.key]==null);
  const extra=exit?.crossingProtection?[]:exit?.crossingShapes??[];
  const shapes=[...(verified?exitRemainingShapes(exit,pose,elapsed,origin):l.plan.shapes),...extra];
  const primary={id:r.aircraftId,...l.plan,shapes,fullShapes:exit?[...l.plan.shapes,...exit.shapes,...extra]:l.plan.fullShapes,stage:l.stage==="Final"?"Landing final":l.stage,grantedAt:l.grantedAt,exitVerified:verified,vacateAt:verified?(exit.startedAt??l.touchdownAt)+(exit.clearMs??exit.durationMs):null,currentShape:verified?liveShape(pose,l.modelId,origin):null};
  // Separate physical ownership makes crossings visible to all Tower and
  // Approach scopes. Releasing one runway never releases the landing runway.
  return [primary,...protections.map(p=>({id:r.aircraftId,airportId:l.plan.airportId,key:p.key,ident:p.key,stage:"Runway crossing",shapes:p.shapes,fullShapes:p.shapes,grantedAt:exit.startedAt??l.touchdownAt}))];
 });
}
// Airborne same-direction finals are sequencing intents, not physical
// runway occupancy. Ground/Tower departure-window protection still sees them.
export function landingConflictOwners(plan,owners){
 return owners.filter(o=>o.stage!=="Exit corridor"&&!(o.stage==="Landing final"&&o.key===plan.key&&o.ident===plan.ident));
}
export function canReserveLanding(plan,id,owners,vehicles=[],origin=null){
 if(!plan)return false;
 if(owners.some(o=>o.id!==id&&(o.key===plan.key||plan.shapes.length&&o.shapes?.length&&liveShapesConflict(plan.shapes,o.shapes))))return false;
 return !origin||!plan.shapes.length||vehicles.every(v=>v.id===id||!liveShapesConflict(plan.shapes,v.runwayClear?[liveShape(v.pose,v.modelId,origin)]:liveStoppingShapes(v,origin)));
}
export function beginLanding(h,plan,at){
 if(h?.status!=="Awaiting Tower landing"||h.at!==at||!plan||!validPose(h.pose)||!h.pose.airborne||h.actualOff==null||plan.airportId!==h.destinationId||plan.ident!==h.runway.ident)throw Error("Invalid Tower landing handoff");
 return {version:1,performanceVersion:pinnedPerformanceVersion(h),stage:"Final",startedAt:at,lastAt:at,grantedAt:at,initialPose:{...h.pose},modelId:h.modelId,flightKey:h.flightKey,routeId:h.routeId,actualOff:h.actualOff,plan};
}
export function stepLanding(l,pose,at,command=null){
 if(!landingActive(l)||at===l.lastAt)return {landing:l,pose};
 const p=l.plan,turn=departureTurnProfile(l.modelId),dt=(at-l.lastAt)/1000;
 if(!turn||!validPose(pose)||!Number.isFinite(dt)||dt<=0||dt>1)throw Error("Invalid Tower landing step");
 const coords=finalCoordinates(p,pose);
 if(l.stage==="Landing roll"){
  const profile=p.braking??landingBrakeProfile(l.modelId),startedAt=l.stopBrakeStartedAt??l.lastAt;
  const normal=normalStoppingBrakePlan(pose.groundSpeedKt,profile),remainingAtStart=p.lengthM+coords.alongNm*1852;
  const brake=l.stopBrake??(normal&&normal.distanceM+getAircraft(l.modelId).lengthM/2+15<=remainingAtStart?normal:stoppingBrakePlan(pose.groundSpeedKt,profile));
  if(!brake){return {pose,landing:{...l,stage:"Rollout unresolved",lastAt:at,reason:"Invalid stopping trajectory"}};}
  const before=progressiveBrakeAt(brake,(l.lastAt-startedAt)/1000),after=progressiveBrakeAt(brake,(at-startedAt)/1000),m=Math.max(0,after.distanceM-before.distanceM);
  const point=offset(pose,pose.heading,m/1852),q=finalCoordinates(p,point),remaining=p.lengthM+q.alongNm*1852;
  const stopped=after.speedKt<=1e-6,overrun=remaining<getAircraft(l.modelId).lengthM/2+5;
  const nextPose={...pose,...point,groundSpeedKt:stopped?0:after.speedKt,iasKt:0,altitudeFt:p.fieldFt,aglFt:0,airborne:false};
  const stage=overrun?"Rollout unresolved":stopped?"Awaiting runway exit":"Landing roll";
  return {pose:nextPose,landing:{...l,stage,lastAt:at,stopBrake:brake,stopBrakeStartedAt:startedAt,brakeDeceleration:after.deceleration,rollM:(l.rollM??0)+m,remainingRunwayM:remaining,...(stopped?{stoppedAt:at}:{}),...(overrun?{reason:"Runway-end margin exceeded"}:{})}};
 }
 if(l.stage==="Go-around"){
  const n=stepMissedApproach(p,p.fieldFt,l.modelId,pose,dt);
  return {pose:n.pose,landing:{...l,lastAt:at,targetIasKt:220,missedBeyondNm:n.beyondNm,verticalRateFpm:n.verticalRateFpm,stage:n.complete?"Missed approach pending":"Go-around",...(n.complete?{completedAt:at}:{})}};
 }
 const look=offset(p.threshold,p.heading+180,Math.max(-1,coords.alongNm-1.2));
 const targetHeading=bearing(pose,look),error=departureHeadingError(pose.heading,targetHeading);
 const nominal=coords.alongNm>4?Math.min(180,p.vappIasKt+20):coords.alongNm>2?p.vappIasKt+8:p.vappIasKt;
 const targetIas=finalSpeedTarget(p.vappIasKt,coords.alongNm,pose,nominal,command);
 const desired=casToTas(targetIas,pose.altitudeFt),speed=pose.groundSpeedKt+clamp(desired-pose.groundSpeedKt,-1.5*dt,1.5*dt),mean=(pose.groundSpeedKt+speed)/2;
 const delta=clamp(error,-departureTurnRate(mean,turn.bankDeg)*dt,departureTurnRate(mean,turn.bankDeg)*dt),heading=norm(pose.heading+delta),point=offset(pose,norm(pose.heading+delta/2),mean*dt/3600),c=finalCoordinates(p,point);
 const distanceToTouchdown=c.alongNm+LANDING_TOUCHDOWN_M/1852;
 const targetAgl=Math.max(0,FINAL_GLIDE_FT_PER_NM*distanceToTouchdown);
 const oldAgl=pose.altitudeFt-p.fieldFt;
 // Near the threshold blend to a shallow flare, still use actual movement.
 const descentLimit=oldAgl<60?600:1200;
 const agl=Math.max(0,Math.min(oldAgl,Math.max(targetAgl,oldAgl-descentLimit*dt/60)));
 const ias=tasToCas(speed,p.fieldFt+agl);
 const nextPose={...point,heading,groundSpeedKt:speed,iasKt:ias,altitudeFt:p.fieldFt+agl,aglFt:agl,airborne:true};
 const positionM=-c.alongNm*1852,remaining=p.lengthM-positionM;
 const needed=stoppingDistanceM(speed,p.braking??landingBrakeProfile(l.modelId))+getAircraft(l.modelId).lengthM/2+10;
 const stable=Math.abs(c.crossNm)*1852<=12&&Math.abs(departureHeadingError(heading,p.heading))<=5&&ias>=p.vappIasKt-LANDING_IAS_LOW_MARGIN_KT&&ias<=p.vappIasKt+LANDING_IAS_HIGH_MARGIN_KT;
 const decisionEvidence=()=>({at,aglFt:agl,positionM,crossTrackM:c.crossNm*1852,headingErrorDeg:departureHeadingError(heading,p.heading),iasKt:ias,vappIasKt:p.vappIasKt,groundSpeedKt:speed,remainingRunwayM:remaining,requiredStoppingM:needed,stable,clearance:l.clearance??null});
 // Runway clearance is rechecked by live Tower every second. If it
 // is still withheld when crossing the 200ft AGL gate, do not descend
 // into a touchdown. Continue to recheck even after a granted gate.
 // Standalone kinematic/legacy fixtures without a clearance remain valid.
 if(l.clearance?.granted===false&&agl<=LANDING_DECISION_AGL_FT){
  return {pose:{...nextPose,altitudeFt:Math.max(p.fieldFt+1,nextPose.altitudeFt),aglFt:Math.max(1,agl)},landing:{...l,stage:"Go-around",lastAt:at,goAroundAt:at,decisionAglFt:agl,decisionEvidence:decisionEvidence(),reason:l.clearance.reason+" at/below "+LANDING_DECISION_AGL_FT+" ft AGL"}};
 }
 const touchdown=agl<=1e-6&&positionM>=LANDING_TOUCHDOWN_M-1&&positionM<=700&&stable&&remaining>=needed;
 if(touchdown)return {pose:{...nextPose,altitudeFt:p.fieldFt,aglFt:0,airborne:false},landing:{...l,stage:"Landing roll",lastAt:at,touchdownAt:at,touchdownPose:{...nextPose,altitudeFt:p.fieldFt,aglFt:0,airborne:false},rollM:0,remainingRunwayM:remaining},touchdown:true};
 // Allow long established finals their model-dependent travel time.
 const initialNm=Math.max(0,finalCoordinates(p,l.initialPose??pose).alongNm);
 const finalBudgetMs=Math.max(8*60000,(initialNm+LANDING_TOUCHDOWN_M/1852)/Math.max(60,p.vappIasKt-10)*3600000+60000);
 const timedOut=at-l.startedAt>finalBudgetMs;
 const failed=positionM>700||agl<=1e-6||timedOut;
 if(failed)return {pose:{...nextPose,altitudeFt:Math.max(p.fieldFt+1,nextPose.altitudeFt),aglFt:Math.max(1,agl)},landing:{...l,stage:"Go-around",lastAt:at,goAroundAt:at,decisionEvidence:decisionEvidence(),reason:timedOut?"Final travel time exceeded":"Unstable touchdown geometry or speed"}};
 return {pose:nextPose,landing:{...l,lastAt:at,targetIasKt:targetIas,alongNm:c.alongNm,crossNm:c.crossNm,verticalRateFpm:(agl-oldAgl)*60/dt}};
}

 // Same-direction final sequencing is independent of runway occupancy.
 // Only the first established Tower final may hold a landing clearance.
export function landingClearance(state,plan,id,pose,owners,vehicles=[],origin=null,records=Object.values(state.records)){
 const free=canReserveLanding(plan,id,landingConflictOwners(plan,owners),vehicles,origin);
 if(!free)return {granted:false,reason:"Runway occupied"};
 const along=finalCoordinates(plan,pose).alongNm;
 const leader=records.some(r=>{
  const l=r.groundPreview?.landing,p=r.groundPreview?.pose;
  if(r.aircraftId===id||l?.stage!=="Final"||l.plan.airportId!==plan.airportId||l.plan.ident!==plan.ident||!p?.airborne)return false;
  const other=finalCoordinates(plan,p).alongNm;
  return Number.isFinite(other)&&(other<along-1e-6||Math.abs(other-along)<=1e-6&&r.aircraftId<id);
 });
 return leader?{granted:false,reason:"Preceding final"}:{granted:true,reason:"Runway clear"};
}
