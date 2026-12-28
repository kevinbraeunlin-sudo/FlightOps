import {createFlightHistoryArchive} from "./flightHistoryArchive.js";
import {measurePerformance,countPerformance} from "./performanceDiagnostics.js";
import {createFailedDepartureMemo} from "./failedDepartureMemo.js";
import {quietCenterGroundWindow,canReuseQuietCenterGround} from "./quietCenterGround.js";
import {towVehicle,updateTowService,applyTowGroundChoice,revalidateTowRoutes,activeGroundTows} from "./poeGroundTow.js";
import {towTugHeading,towEngagement} from "./towTugPose.js";
import {beginDepartureTug,finishDepartureTugPush,departureTugWaiting,departureTugMarker} from "./departureTugService.js";
import {towMotionSnapshot} from "./towMapMotion.js";
// POE-04: independent first-outbound live state. No legacy traffic reservations,
// POE-05: live Tower owns authorized runway movements and initial climb.
// POE-06: Departure owns the live post-handoff initial climb.
import {createOwnedLifecycleTransitions,ACTUAL_TURNAROUND} from "./progressiveLifecycle.js";
import {createRunwayRecordIndex} from "./progressiveRunwayHistory.js";
import {initializeMappedLifecycle} from "./progressiveLifecycleInitialization.js";
import {prepareProgressiveGround,completeProgressivePushback} from "./progressiveGround.js";
import {departurePlanRetryEligible,departurePlanWakeAt,DEPARTURE_PLAN_RETRY_MS,blockedDepartureExpired} from "./departurePlanRetry.js";
import {liveShapesConflict,liveGroundPath,livePose,liveRunwayLimit,runwayBarriers,liveRunwayIntrusion,stepLiveGround,liveStoppingShapes,liveGroundCanContinue,liveSweep,LIVE_STEP_MS} from "./liveAircraftGround.js";
import {getAircraft} from "./aircraft.js";
import {stoppedWaitCycles,recoverySignature} from "./groundDeadlock.js";
import {groundStepCycles} from "./liveAircraftGround.js";
import {tryGroundRecoveryRoute,tryArrivalRecoveryRoute} from "./groundRecoveryRouting.js";
import {opposingArrivalTaxiCorridors,opposingDepartureTaxiCorridors} from "./progressiveOpposingTaxi.js";
import {towerPlan,towerQueue,towerCanLineUp,towerTakeoffWait,towerRollPose,towerClimbPose,towerOwners} from "./progressiveTower.js";
import {physicalRunway} from "./runwayIdentity.js";
import {crossingPlan,crossingGrantBlocker,nextCrossingContact,contactCrossingTower,completeCrossingContact} from "./progressiveRunwayCrossing.js";
import {airportRunwayCandidates,bearing} from "./runwayPlanning.js";
import {beginDeparture,stepDeparture} from "./progressiveDeparture.js";
import {pinnedPerformanceVersion} from "./flightPerformance.js";
import {coordinateDepartures,makeCenterHandoff,fixedMissedConflicts} from "./progressiveDepartureControl.js";
import {selectFlightPlan} from "./flightPlanVariants.js";
import {recordDeliveryDecision,stripController} from "./progressiveFlightStrip.js";
import {groundClearanceKind,prepareGroundClearance,authorizeGroundProposal,endGroundClearance} from "./progressiveGroundClearance.js";
import {beginCenter,stepCenter,makeApproachHandoff} from "./progressiveCenter.js";
import {coordinateCenters,CENTER_CONTROL_INTERVAL_MS} from "./progressiveCenterControl.js";
import {beginApproach,stepApproach,approachActive,makeLandingHandoff,reassessApproachRunway,APPROACH_RUNWAY_RECHECK_MS,finalCoordinates,beginApproachGoAround,rejoinMissedApproach,MISSED_CIRCUIT_AGL_FT} from "./progressiveApproach.js";
import {coordinateApproaches,approachRunwayKey,finalTrafficGap,coordinateFinalSpeeds,finalGoAroundReason,untrackedHandoffHistory} from "./progressiveApproachControl.js";
import {retainFinalSpeedInstruction,finalSpeedGate} from "./finalSpeed.js";
import {landingPlan,beginLanding,stepLanding,landingActive,landingOwners,landingOwnsRunway,canReserveLanding,landingConflictOwners} from "./progressiveLanding.js";
import {progressiveExitCandidates,exitPose,exitRemainingShapes,lineUpBehindExit,exitPathProgress,exitGroundPath,releaseExitCrossings} from "./progressiveRunwayExit.js";
import {rolloutTraffic,rolloutUrgent,chooseRollout} from "./progressiveRolloutControl.js";
import {progressiveBrakeAt} from "./progressiveLandingBrake.js";
import {liveGroundPreviewPath} from "./liveGroundPreviewPath.js";
import {arrivalWindow,finalSlotDeadline,fitsArrivalSlot,refreshPatternWindows,patternWindowCurrent,PATTERN_WINDOW_RECHECK_MS} from "./progressiveArrivalWindow.js";
import {prepareProgressiveTaxiIn,prepareRollingTaxiIn,taxiInLimit,TAXI_IN_RETRY_MS,predictedArrivalTaxiDistance} from "./progressiveTaxiIn.js";
import {reserveArrivalStand,groundArrivalReservation,releaseInvalidArrivalStand,arrivalStandPool,arrivalReservationDue} from "./progressiveArrivalStand.js";
import {distance} from "./runwayPlanning.js";
import {createArrivalPlanProbe} from "./progressiveArrivalPlan.js";
import {STAND_RELEASE_RECHECK_MS,standReleaseArrivalETA} from "./progressiveStandRelease.js";
import {retireGhostDepartures} from "./legacyGhostRetirement.js";
import {activationDepartureWait} from "./airportActivation.js";
const clone=x=>JSON.parse(JSON.stringify(x));

// Ground-only forecast protection for one imminent, source-verified exit.
// The normal AFC spatial/braking controller consumes it as a local movement
// constraint, not as runway ownership, a taxiway lock or a clearance.
// A forecast must NEVER be inserted over an actual stopping envelope.
export const ARRIVAL_EXIT_PROTECTION_LEAD_MS=15*60000;
export function arrivalExitGroundCorridors(state,origin,data,vehicles,owners,now,departBefore=new Set()){
 if(data?.source!=="x-plane-apt.dat")return [];
 const candidates=[];
 for(const t of state.tails){
  const r=state.records[t.flightKey],g=r?.groundPreview,p=r?.arrivalStand?.arrivalPlan,l=g?.landing,a=g?.approach;
  if(r?.destinationId!==origin.id||r.arrivalStand?.status!=="Reserved"||!p||p.airportId!==origin.id||p.modelId!==t.modelId||p.source!==data.source||p.sourceFetchedAt!==(data.fetchedAt??null))continue;
  if(l&&(!["Final","Landing roll","Awaiting runway exit"].includes(l.stage)||l.exit)||!l&&(r.actual?.ON!=null||!g.pose?.airborne||a?.stage==="Go-around"||a?.stage==="Hold"||!a&&g.center?.descentStartedAt==null))continue;
  const runway=l?.plan?.ident??a?.runway?.ident??g.arrivalIntent?.runway?.ident??p.runwayEnd;
  if(runway!==p.runwayEnd)continue;
  const eta=l&&l.stage!=="Final"?now:standReleaseArrivalETA(r,now,origin);
  if(!Number.isFinite(eta)||eta>now+ARRIVAL_EXIT_PROTECTION_LEAD_MS)continue;
  const shapes=p.exitGroundShapes;
  if(!Array.isArray(shapes)||!shapes.length||shapes.some(x=>![x.x,x.y,x.halfLength,x.halfWidth,x.u?.x,x.u?.y,x.v?.x,x.v?.y].every(Number.isFinite)||x.halfLength<=0||x.halfWidth<=0))continue;
  candidates.push({tailId:t.id,eta,key:physicalRunway(p.runwayEnd),shapes,airborne:r.actual?.ON==null});
 }
 if(!candidates.length)return [];
 const envelopes=vehicles.map(v=>({id:v.id,shapes:liveStoppingShapes(v,origin)})),result=[];
 for(const c of candidates.sort((a,b)=>a.eta-b.eta||a.tailId-b.tailId)){
  if(!c.key||result.some(o=>o.key===c.key||liveShapesConflict(o.shapes,c.shapes)))continue;
  // Actual occupants or previously granted movements cannot be displaced
  // by a forecast. Recheck next tick; a blocked forecast is not clearance.
  const exempt=c.airborne?vehicles.filter(v=>departBefore.has(c.tailId+":"+v.id)).map(v=>v.id):[];
  if(envelopes.some(v=>v.id!==c.tailId&&!exempt.includes(v.id)&&liveShapesConflict(c.shapes,v.shapes))||
     owners.some(o=>o.id!==c.tailId&&!["Landing final","Go-around"].includes(o.stage)&&liveShapesConflict(c.shapes,o.shapes??[])))continue;
  result.push({id:"arrival-exit:"+c.tailId,stage:"Ground arrival exit",key:c.key,shapes:c.shapes,admittedIds:[c.tailId,...exempt.filter(id=>id!==c.tailId)]});
 }
 return result;
}


// Checkpoint-local index only: no cache enters a save or changes aircraft order.
// Lifecycle events replace the state/tails array; ghost retirement may replace
// it as well. Validate the indexed slot and fall back to a fresh scan if an
// in-place edit or reorder has made it stale.
export function createLiveTailLookup(){
 let indexed=null,size=-1,slots=new Map();
 function rebuild(tails){
  indexed=tails;size=tails.length;slots=new Map();
  for(let i=0;i<tails.length;i++)if(!slots.has(tails[i].id))slots.set(tails[i].id,i);
 }
 return (tails,id)=>{
  if(tails!==indexed||tails.length!==size)rebuild(tails);
  const slot=slots.get(id);
  if(slot!==undefined&&tails[slot]?.id===id)return tails[slot];
  const found=tails.find(t=>t.id===id);
  if(found||slot!==undefined)rebuild(tails);
  return found;
 };
}

export function initLiveProgressiveDay(scenario,initial,from,to){
 return initLiveProgressiveDayFromOccupancy(scenario,initial?.gateState?.occupied||[],from,to);
}
export function initLiveProgressiveDayFromOccupancy(scenario,occupied,from,to){
 const s=initializeMappedLifecycle(scenario,occupied,from,to);s.groundMode="live-outbound";s.turnaroundMode=ACTUAL_TURNAROUND;
 return s;
}
export function liveLabMarkers(s,scenario){
 if(!s)return [];
 const home=scenario.profile.homebase,mapped=new Set((scenario.mappedAirports??[home]).map(a=>a.id));
 return s.tails.flatMap(t=>{
  const r=s.records[t.flightKey],g=r?.groundPreview,stand=(s.parkedStands??s.initialStands)[t.id],tower=g?.tower;
  if(!mapped.has(t.airportId)&&tower?.stage!=="Initial climb"&&g?.departure?.stage!=="Climb"&&!(g?.center&&g.center.stage!=="Complete")&&!approachActive(g?.approach)&&!landingActive(g?.landing)&&!landingOwnsRunway(g?.landing))return [];
  const tow=s.groundTows?.[t.id],pose=tow?.pose??(g?.pose||(stand?.position&&{...stand.position,heading:stand.heading,groundSpeedKt:0}));
  if(!pose||!Number.isFinite(pose.heading))return [];
  const carrier=scenario.carriers[t.id],tugPath=tow?.plan.paths[tow.leg],departureTug=!tow?departureTugMarker(g,t,s.cursor,r?.scheduled):null;
  const tugHeading=tugPath?towTugHeading(tugPath,tow.s,t.modelId):null;
  return [{id:t.id,airportId:t.airportId,modelId:t.modelId,carrier,...(tow?{towMotion:towMotionSnapshot(tow,s.cursor),towEngagement:towEngagement(tow,s.cursor)}:{}),...(tugHeading!=null?{towTugHeading:tugHeading}:{}),...departureTug,number:r?carrier+r.number:carrier+" "+t.id,...pose,airborne:pose.airborne===true,parked:!tow&&!pose.airborne&&r?.actual.OUT==null&&t.phase!=="Landing"&&t.phase!=="Taxi-in",ghost:!!r?.ghost,...(r?{controller:stripController(r,t)}:{}),phase:tow?.stage||departureTug?.phase||(g?.landing?.stage==="Final"&&g.landing.clearance?(g.landing.clearance.granted?"Cleared to land":"Tower final · awaiting clearance"):null)||(g?.crossingContact?.controller==="Tower"?g.stage==="Runway crossing"?"Tower · runway crossing":g.stage==="Awaiting runway crossing"?"Tower · "+(g.towerWait||"awaiting crossing clearance"):"Tower · taxi between runways":null)||g?.towerWait||g?.reason||r?.activationWait||g?.stage||t.phase,standLabel:r?.arrivalStand?.stand?.label??g?.taxiIn?.stand?.label??g?.stand?.label??stand?.label}];
 });
}
export function liveLabReport(s,scenario){
 if(!s)return null;
 const home=scenario.profile.homebase.id,mapped=new Set((scenario.mappedAirports??[scenario.profile.homebase]).map(a=>a.id)),local=s.tails.filter(t=>mapped.has(t.airportId)),g=local.map(t=>s.records[t.flightKey]?.groundPreview).filter(Boolean);
 const cycles=stoppedWaitCycles(local.map(t=>{const x=s.records[t.flightKey]?.groundPreview;return {id:t.id,active:!!x?.motion&&!x.motion.complete,stopped:x?.pose?.groundSpeedKt<=.01,blocker:x?.blocker};}));
 const taxiIn={active:g.filter(x=>x.taxiIn&&x.motion&&!x.motion.complete).length,waitingStand:g.filter(x=>x.stage==="Awaiting taxi-in"||x.stage==="Taxi-in waiting stand").length,onBlock:Object.values(s.records).filter(r=>r.actual.IN!=null).length};
 const recovery=s.groundRecovery||{priority:0,reroutes:0,attempts:0},rows=Object.values(s.records),owners=[...towerOwners(s),...landingOwners(s).filter(o=>mapped.has(o.airportId))];
 const tower={crossingContacts:g.filter(x=>x.crossingContact?.controller==="Tower").length,crossingBetween:g.filter(x=>x.crossingContact?.controller==="Tower"&&x.crossingContact.next&&x.stage!=="Runway crossing"&&x.stage!=="Awaiting runway crossing").length,crossingWaiting:g.filter(x=>x.stage==="Awaiting runway crossing").length,crossingActive:g.filter(x=>x.stage==="Runway crossing").length,crossingCompleted:rows.reduce((n,r)=>n+(r.groundPreview?.crossingHistory?.length||0),0),active:owners.map(o=>({id:o.id,airportId:o.airportId,runway:o.ident,stage:o.stage})),lineup:g.filter(x=>x.tower?.stage==="Line-up").length,linedUp:g.filter(x=>x.tower?.stage==="Line-up ready").length,wakeWaiting:g.filter(x=>x.towerWait==="Wake separation").length,takeoff:g.filter(x=>x.tower?.stage==="Takeoff").length,airborne:rows.filter(r=>r.actual.OFF!=null).length,handoffs:rows.filter(r=>r.groundPreview?.tower?.stage==="Handoff").length};
 const departures=rows.map(r=>r.groundPreview?.departure).filter(Boolean),departure={active:departures.filter(d=>d.stage==="Climb").length,completed:departures.filter(d=>d.stage==="Complete").length,restricted:departures.filter(d=>d.stage==="Climb"&&d.coordination?.command).length,missedVectors:departures.filter(d=>d.stage==="Climb"&&d.coordination?.command?.headingDeg!=null).length,missedInitialClimbConflicts:rows.filter(r=>r.groundPreview?.tower?.missedConflict).length,unresolved:departures.filter(d=>d.stage==="Climb"&&d.coordination?.unresolved).length,centerPending:rows.filter(r=>r.groundPreview?.centerHandoff&&!r.groundPreview?.center).length};
 const centers=rows.map(r=>r.groundPreview?.center).filter(Boolean),center={climb:centers.filter(c=>c.stage==="Climb").length,cruise:centers.filter(c=>c.stage==="Cruise").length,descent:centers.filter(c=>c.stage==="Descent").length,approachPending:rows.filter(r=>r.groundPreview?.approachHandoff&&!r.groundPreview?.approach).length,highEntries:centers.filter(c=>c.stage==="Complete"&&c.entryHigh).length,restricted:centers.filter(c=>c.stage!=="Complete"&&c.coordination?.command).length,unresolved:centers.filter(c=>c.stage!=="Complete"&&c.coordination?.unresolved).length,actualConflicts:centers.filter(c=>c.stage!=="Complete"&&c.coordination?.actual).length};
 const approaches=rows.map(r=>r.groundPreview?.approach).filter(Boolean),approach={entry:approaches.filter(a=>a.stage==="Entry").length,downwind:approaches.filter(a=>a.stage==="Downwind").length,base:approaches.filter(a=>a.stage==="Base").length,final:approaches.filter(a=>a.stage==="Final").length,holding:approaches.filter(a=>a.stage==="Hold").length,restricted:approaches.filter(a=>approachActive(a)&&a.sequence?.command?.speedIasKt!=null).length,loss:approaches.filter(a=>approachActive(a)&&a.sequence?.currentLoss).length,unavailable:approaches.filter(a=>a.stage==="Unavailable").length,unresolved:approaches.filter(a=>a.stage==="Unresolved").length,towerPending:rows.filter(r=>r.groundPreview?.landingHandoff&&!r.groundPreview?.landing).length};
 const landings=rows.map(r=>r.groundPreview?.landing).filter(Boolean),landing={final:landings.filter(l=>l.stage==="Final").length,roll:landings.filter(l=>l.stage==="Landing roll").length,exiting:landings.filter(l=>l.stage==="Runway exit"||l.stage==="Runway clear").length,longRollout:landings.filter(l=>l.rolloutDecision?.mode==="Long Rollout Permitted").length,expedite:landings.filter(l=>l.rolloutDecision?.mode==="Expedite Vacate").length,vacated:landings.filter(l=>l.stage==="Vacated").length,awaitingExit:landings.filter(l=>l.stage==="Awaiting runway exit").length,clearedFinal:landings.filter(l=>l.stage==="Final"&&l.clearance?.granted).length,waitingClearance:landings.filter(l=>l.stage==="Final"&&!l.clearance?.granted).length,exitRetries:landings.reduce((n,l)=>n+(l.exitAttempts??0),0),goAround:landings.filter(l=>l.stage==="Go-around"||l.stage==="Missed approach pending").length+approaches.filter(a=>a.stage==="Go-around").length,goAroundAttempts:approaches.reduce((n,a)=>n+(a.goAroundCount??0),0)+landings.filter(l=>l.stage==="Go-around"||l.stage==="Missed approach pending").length,on:rows.filter(r=>r.actual.ON!=null).length,unresolved:landings.filter(l=>l.stage==="Rollout unresolved").length};
 const arrivalStands={reserved:rows.filter(r=>r.arrivalStand?.status==="Reserved").length,pending:rows.filter(r=>r.arrivalStand?.status==="Pending").length,occupied:rows.filter(r=>r.arrivalStand?.status==="Occupied").length};
 const airports=(scenario.mappedAirports??[scenario.profile.homebase]).map(a=>{const tails=local.filter(t=>t.airportId===a.id);return {id:a.id,icao:a.icao,ground:tails.length,unlocated:tails.filter(t=>!s.records[t.flightKey]?.groundPreview?.pose&&!(s.parkedStands??s.initialStands)[t.id]).length,arrivals:rows.filter(r=>r.destinationId===a.id&&r.actual.ON!=null).length,onBlock:rows.filter(r=>r.destinationId===a.id&&r.actual.IN!=null).length,departures:rows.filter(r=>r.originId===a.id&&r.actual.OFF!=null).length};});
 const turnaround={active:s.tails.filter(t=>t.tasks?.some(x=>x.status==="active")).length,waitingNext:s.tails.filter(t=>t.flightKey&&s.records[t.flightKey]?.turnaround?.previousFlightKey&&t.phase==="Parked").length,linked:rows.filter(r=>r.turnaround?.previousFlightKey).length,departedAgain:rows.filter(r=>r.turnaround?.previousFlightKey&&r.actual.OUT!=null).length,completedNextLeg:rows.filter(r=>r.turnaround?.previousFlightKey&&r.actual.IN!=null).length,terminalCleanup:rows.filter(r=>r.arrivalService?.status==="complete").length};
 return {airports,cycles,tower,departure,center,approach,landing,taxiIn,arrivalStands,turnaround,recovery:{priority:recovery.priority,reroutes:recovery.reroutes,attempts:recovery.attempts},crossingYields:g.filter(x=>x.crossingYields?.length).length,slow:g.filter(x=>x.motion&&!x.motion.complete&&x.pose?.groundSpeedKt>.01&&x.pose.groundSpeedKt<1).length,idle:g.filter(x=>x.motion&&!x.motion.complete&&x.pose?.groundSpeedKt<=.01&&x.blocker==null).length,runwayIntrusions:g.filter(x=>x.runwayIntrusion?.length).length,local:local.length,unlocated:local.length-liveLabMarkers(s,scenario).filter(m=>!m.airborne&&local.some(t=>t.id===m.id)).length,moving:g.filter(x=>x.motion&&!x.motion.complete&&x.pose?.groundSpeedKt>.01).length,waiting:g.filter(x=>x.motion&&!x.motion.complete&&x.pose?.groundSpeedKt<=.01&&x.blocker!=null).length,holding:local.filter(t=>t.phase==="Holding point").length,blocked:g.filter(x=>x.stage==="Blocked"||x.stage==="Awaiting runway crossing").length,ready:g.filter(x=>x.stage==="Taxi route ready").length};
}
export function advanceLiveProgressiveDay(state,target,rootCtx){
 if(state.groundMode!=="live-outbound"||target<state.cursor)throw Error("Invalid live ground checkpoint");
 target=Math.floor(target/LIVE_STEP_MS)*LIVE_STEP_MS;
 let s=measurePerformance("poe-lifecycle-copy",()=>clone(state));
 // Build the complete runway/wake index before partitioning the private
 // working state. Preserve full handoff history and rejoin before return.
 const runwayIndex=createRunwayRecordIndex(s);
 const archive=measurePerformance("poe-history-archive-split",()=>createFlightHistoryArchive(s,{enabled:rootCtx.dynamicActivation===true&&rootCtx.archiveCompletedHistory!==false}));
 s=archive.liveState;
 const lifecycle=createOwnedLifecycleTransitions(s);
 s.groundRecovery??={priority:0,reroutes:0,attempts:0};
 s.parkedStands??=clone(s.initialStands);
 const airports=rootCtx.mappedAirports??[rootCtx.profile.homebase],scopes=airports.map(airport=>{
  const data=rootCtx.groundByAirport?.[airport.id]??(airport.id===rootCtx.profile.homebase.id?rootCtx.data:null);
  if(!data)throw Error("Missing mapped airport "+airport.id);
  return {origin:airport,ctx:{...rootCtx,data,failedDepartureMemo:rootCtx.dynamicActivation===true&&rootCtx.failedDepartureMemo!==false?createFailedDepartureMemo():null,profile:{...rootCtx.profile,homebase:airport}},barriers:runwayBarriers(data,airport),paths:new Map()};
 });
 if(!scopes.length||new Set(scopes.map(q=>q.origin.id)).size!==scopes.length)throw Error("Invalid mapped airport scope");
 if(activeGroundTows(s).length)revalidateTowRoutes(s,scopes);
 let origin,ctx,barriers,paths,currentScope;
 function useScope(q){currentScope=q;({origin,ctx,barriers,paths}=q);}
 const scopeIndex=new Map(scopes.map(q=>[q.origin.id,q]));
 function scopeFor(id){return scopeIndex.get(id);}
 function withScope(q,fn){const previous=currentScope;useScope(q??scopes[0]);try{return fn();}finally{useScope(previous);}}
 useScope(scopes[0]);
 // The configuration is immutable for this checkpoint. Avoid scanning every
 // route and purchased aircraft again on every simulated second.
 const routesById=new Map(),fleetById=new Map();
 for(const r of rootCtx.profile.routes||[])if(!routesById.has(r.id))routesById.set(r.id,r);
 for(const a of rootCtx.profile.fleet||[])if(!fleetById.has(a.id))fleetById.set(a.id,a);
 const lookupTail=createLiveTailLookup(),tailById=id=>lookupTail(s.tails,id);
 const record=t=>s.records[t.flightKey];
 const route=r=>routesById.get(r.routeId);
 const local=()=>s.tails.filter(t=>t.airportId===origin.id);
 // Scope queue demand to the actual airport and exclude the requesting tail.
 function departureLoad(exclude){
  const runways={},entries={};
  for(const t of local()){
   if(t.id===exclude)continue;
   const r=record(t),g=r?.groundPreview;
   if(!g||r.actual?.OFF!=null||!["Pushback","Taxi route ready","Taxi-out","Holding point","Awaiting runway crossing","Runway crossing","Line-up","Line-up ready","Takeoff"].includes(g.stage))continue;
   const rw=g.taxi?.runwayEnd??g.runwayEnd,node=g.taxi?.runwayNodeId??g.departureSelection?.node;
   if(!rw)continue;
   runways[rw]=(runways[rw]??0)+1;
   if(node!=null){const key=rw+":"+node;entries[key]=(entries[key]??0)+1;}
  }
  return {runways,entries};
 }
 const towerEnabled=ctx.towerEnabled!==false,departureEnabled=ctx.departureEnabled!==false,centerEnabled=ctx.centerEnabled!==false,approachEnabled=ctx.approachEnabled!==false,landingEnabled=ctx.landingEnabled!==false&&towerEnabled;
 const localOwners=()=>measurePerformance("poe-detail-runway-owners",()=>[...runwayIndex.tower(s,origin.id),...runwayIndex.landing(s,origin.id,origin)]);
 // The arrival remains the logical owner for other arrivals and crossings.
 // Only its explicitly timed departure can use the future runway slot.
 const departureSlotOwners=(owners,window,plan)=>owners.filter(o=>!(o.stage==="Landing final"&&o.key===plan.key&&o.ident===plan.ident&&window.finalSlots?.includes(o.id)));
 const lineTimeCache=new WeakMap();
 function lineUpSeconds(t,g,path,plan){
  const prior=lineTimeCache.get(path);
  if(prior?.start===g.motion.s)return prior.seconds;
  let v={id:t.id,modelId:t.modelId,path,s:g.motion.s,v:0,end:plan.lineEnd,pose:livePose(path,g.motion.s)},seconds=Math.ceil((plan.lineEnd-g.motion.s)/2)+20;
  // Predict on the exact mapped path with the same acceleration, turn and
  // braking controller. No traffic in the probe; actual movement rechecks.
  try{
   for(let i=1;i<=240;i++){
    v=stepLiveGround([v],origin)[0];
    if(v.complete){seconds=i+10;break;}
    if(v.movedM<1e-6&&v.v<1e-6)break;
   }
  }catch{/* retain the conservative original estimate */}
  lineTimeCache.set(path,{start:g.motion.s,seconds});
  return seconds;
 }
 const localVehicles=()=>local().flatMap(v=>{const tow=towVehicle(s,v);if(tow)return [tow];const g=record(v)?.groundPreview,stand=(s.parkedStands??s.initialStands)[v.id],pose=g?.pose??stand?.position;if(!pose)return [];const m=g?.landing&&!g?.taxiIn&&g?.motion?.kind!=="exit ground"?null:g?.motion,active=m&&!m.complete&&!departureTugWaiting(g);return [{id:v.id,modelId:v.modelId,runwayClear:m?.kind==="exit ground",pose:{...pose,heading:pose.heading??stand?.heading??0},...(active?{path:ensurePath(v,g),s:m.s,v:m.v,end:m.end}: {})}];});
 const hasAirMotion=()=>s.tails.some(t=>{const g=record(t)?.groundPreview;return g?.departure?.stage==="Climb"||g?.center&&g.center.stage!=="Complete"||approachActive(g?.approach)||landingActive(g?.landing);});
 function integratedArrivalRequired(id){
  const q=scopeFor(id);
  return !!q&&q.ctx.data?.source==="x-plane-apt.dat"&&q.ctx.earlyStandEnabled!==false&&q.ctx.taxiInEnabled===true&&q.ctx.runwayExitEnabled!==false&&landingEnabled;
 }
 function updateArrivalStand(t,r,at,trigger,runway=null){
  if(ctx.earlyStandEnabled===false||!r||r.actual.ON!=null||r.actual.IN!=null)return;
  const integrated=integratedArrivalRequired(r.destinationId),old=r.arrivalStand,scope=scopeFor(r.destinationId);
  const oldPlan=old?.arrivalPlan,future=old?.releaseForecast;
  const changed=integrated&&old?.status==="Reserved"&&(!oldPlan||!Array.isArray(oldPlan.exitGroundShapes)||oldPlan.sourceFetchedAt!==(scope.ctx.data.fetchedAt??null)||runway&&oldPlan.runwayEnd!==runway.ident||future&&(at-future.checkedAt>=STAND_RELEASE_RECHECK_MS||at>=future.estimatedReleaseAt));
  if(old?.status==="Reserved"&&!changed||old?.retryAt>at)return;
  withScope(scope,()=>{
   const env=ctx.environmentAt(at),g=r.groundPreview;
   const eligible=integrated?airportRunwayCandidates(origin,g?.pose?.heading??0,"arrival",env,ctx.profile,t.modelId):[];
   const runways=runway?eligible.filter(x=>x.ident===runway.ident):eligible;
   const probe=integrated?createArrivalPlanProbe(ctx,t,r,at,barriers,runways):null;
   countPerformance("poe-arrival-stand-attempts");
   r.arrivalStand=measurePerformance("poe-detail-arrival-stand-plan",()=>reserveArrivalStand(ctx,s,t,r,at,barriers,r.destinationId===origin.id?localVehicles():[],trigger,runway,probe));
  });
 }
 // Commit an inbound runway in the terminal descent, before Approach handoff.
 // Refresh only on a bounded cadence; retain it while operationally eligible.
 function assignArrivalIntent(g,at,r,t){
  if(!approachEnabled||!g.center||g.center.remainingNm>30||g.center.waypointProgress&&g.center.waypointProgress.nextIndex<g.center.waypointProgress.legs.length)return;
  if(g.arrivalIntent&&at-g.arrivalIntent.checkedAt<30000)return;
  const destination=route(r).destination,candidates=airportRunwayCandidates(destination,g.pose.heading,"arrival",ctx.environmentAt(at),ctx.profile,t.modelId);
  const old=candidates.find(x=>x.ident===r.arrivalStand?.arrivalPlan?.runwayEnd)??candidates.find(x=>x.ident===g.arrivalIntent?.runway?.ident),best=old??candidates[0];
  g.arrivalIntent={checkedAt:at,runway:best?{ident:best.ident,threshold:best.threshold,opposite:best.opposite,heading:best.heading}:null};
 }
 function finishCenter(g,at,r,t){
  assignArrivalIntent(g,at,r,t);
  g.approachHandoff=makeApproachHandoff(g.center,g.pose,at);g.stage="Awaiting Approach";
  if(approachEnabled){g.approach=beginApproach(g.approachHandoff,route(r).destination,t.modelId,at,ctx.environmentAt(at),ctx.profile,g.arrivalIntent?.runway?.ident);g.stage="Approach "+g.approach.stage.toLowerCase();updateArrivalStand(t,r,at,"Approach entry",g.approach.runway);}
  else updateArrivalStand(t,r,at,"Center handoff");
 }
 function selectRollout(...args){
  countPerformance("poe-arrival-rollout-attempts");
  return measurePerformance("poe-detail-arrival-rollout",()=>selectRolloutImpl(...args));
 }
 function selectRolloutImpl(t,r,g,at,traffic){
  const l=g.landing,reserved=r.arrivalStand?.status==="Reserved"?r.arrivalStand.stand:null;
  const old=l.exit,elapsed=old?(at-(old.startedAt??l.touchdownAt))/1000:0;
  // Do not reapply touchdown delay or reset braking on an in-progress plan.
  // Legacy exits are left intact during escalation because their ramp is unknown.
  if(old&&old.brake.version!==1)return null;
  const stopElapsed=l.stopBrake?Math.max(0,(at-(l.stopBrakeStartedAt??at))/1000):0;
  const a=old?progressiveBrakeAt(old.brake,elapsed).deceleration:l.stage==="Landing roll"&&l.stopBrake?progressiveBrakeAt(l.stopBrake,stopElapsed).deceleration:0;
  const delay=old?Math.max(0,l.plan.braking?.delay-elapsed||0):l.stopBrake?Math.max(0,l.plan.braking?.delay-stopElapsed||0):null;
  const vehicles=localVehicles(),owners=localOwners();
  // Early reservation may still be pending at touchdown. Use the same
  // compatible/free stand pool as Ground for a read-only exit forecast.
  // No reservation or airport admission is created by this lookahead.
  const pool=measurePerformance("poe-detail-arrival-stand-pool",()=>arrivalStandPool(ctx,s,t,r,at,barriers,vehicles,l.plan)),forecast=[];
  if(pool){
   let remaining=[...pool.remaining];
   for(let i=0;i<8&&remaining.length;i++){
    const stand=(reserved&&pool.pick(remaining.filter(x=>x.id===reserved.id)))||pool.pick(remaining);
    if(!stand)break;
    forecast.push(stand);remaining=remaining.filter(x=>x.id!==stand.id);
   }
  }
  const stand=forecast[0]??null;
  const candidates=mode=>progressiveExitCandidates(ctx.data,origin,barriers,l,g.pose,vehicles,owners,t.id,mode,a,delay,!!stand);
  const gateCache=new Map();
  // chooseRollout shallow-copies only the selected exit and adds its
  // start time. Its path, chain and release geometry remain identical.
  // Cache within this decision only; no claim survives a traffic change.
  const gateKey=e=>e.path??e;
  const gate=e=>{
   const key=gateKey(e);
   if(gateCache.has(key)){countPerformance("poe-arrival-taxi-lookahead-hits");return gateCache.get(key)?.distance??null;}
   const pose=exitPose(e,e.durationMs,l.plan.fieldFt);
   for(const candidate of forecast){
    const distance=predictedArrivalTaxiDistance(ctx,t,r,e,pose,barriers,candidate);
    if(Number.isFinite(distance)){gateCache.set(key,{stand:candidate,distance});return distance;}
   }
   gateCache.set(key,null);return null;
  };
  // Once on the runway physical clearance is paramount. Prefer a reachable
  // exit if it meets the current arrival deadline; otherwise retain the
  // safe runway-vacating fallback. No new clearance or movement authority.
  const onward=rows=>{
   if(!integratedArrivalRequired(r.destinationId)||!stand)return rows;
   const reachable=rows.filter(e=>Number.isFinite(gate(e))&&(traffic.nextArrivalAt==null||at+e.clearMs+5000<traffic.nextArrivalAt));
   return reachable.length?reachable:rows;
  };
  const attachStand=choice=>{
   if(!choice||!integratedArrivalRequired(r.destinationId))return choice;
   // The shallow clone retains the exact candidate path identity.
   gate(choice.exit);
   const match=gateCache.get(gateKey(choice.exit));
   if(match){
    choice.decision={...choice.decision,standId:match.stand.id,standLabel:match.stand.label,taxiM:match.distance};
    if(r.arrivalStand?.stand?.id!==match.stand.id)r.arrivalStand=groundArrivalReservation(r,t,match.stand,at);
   }
   return choice;
  };
  const normal=candidates("Normal");
  const firstNormal=normal.find(e=>!e.onwardAlternative)??normal[0];
  const urgent=!!old||rolloutUrgent(traffic,at,firstNormal?.clearMs??0);
  // A later normally reachable exit is preferred over a higher brake
  // setting merely to catch an earlier or high-speed exit. Escalate
  // only for a concrete traffic deadline or a verified need to vacate.
  const normalChoice=chooseRollout(onward(normal),traffic,at,stand,gate);
  const deadlineMissed=traffic.nextArrivalAt!=null&&(!normalChoice||normalChoice.decision.predictedClearAt+5000>=traffic.nextArrivalAt);
  if(urgent&&(!normalChoice||deadlineMissed)){
   const fast=candidates("Expedite"),choice=chooseRollout(onward(fast),traffic,at,stand,gate,true);
   if(choice&&(!normalChoice||choice.decision.predictedClearAt<normalChoice.decision.predictedClearAt)){
    choice.decision={...choice.decision,mode:"Expedite Vacate",reason:"Traffic requires earlier verified clearance"};
    return attachStand(choice);
   }
  }
  const choice=normalChoice;
  if(choice?.decision.mode==="Long Rollout Permitted"){
   const comfort=candidates("Comfort").find(e=>e.node===choice.exit.node&&e.releaseNodeId===choice.exit.releaseNodeId&&e.chain.join(",")===choice.exit.chain.join(","));
   if(comfort&&comfort.clearMs<=firstNormal.clearMs+60000&&!rolloutUrgent(traffic,at,comfort.clearMs)&&Number.isFinite(gate(comfort))){
    return attachStand({exit:{...comfort,startedAt:at},decision:{...choice.decision,brakeMode:"Comfort",predictedClearAt:at+comfort.clearMs,predictedReleaseAt:at+comfort.durationMs}});
   }
  }
  return attachStand(choice);
 }
 function rejoinFromTower(t,r,g,at){
  const l=g.landing,previous=g.approach;
  const runway=previous?.runway??{ident:l.plan.ident,heading:l.plan.heading,threshold:l.plan.threshold,opposite:l.plan.opposite,lengthFt:l.plan.lengthM/.3048,operatingFlow:l.plan.operatingFlow};
  const seed={...previous,version:1,performanceVersion:pinnedPerformanceVersion(l),flightKey:l.flightKey,routeId:l.routeId,modelId:l.modelId,actualOff:l.actualOff,destinationId:r.destinationId,destination:previous?.destination??{lat:route(r).destination.lat,lng:route(r).destination.lng},runway,fieldFt:l.plan.fieldFt,goAroundAt:l.goAroundAt,goAroundReason:l.reason,goAroundCount:(previous?.goAroundCount??0)+1};
  g.lastMissedHandoff=g.landingHandoff??g.lastMissedHandoff;delete g.landingHandoff;
  g.lastMissedApproach={at,reason:l.reason,runway:runway.ident,...(l.decisionEvidence?{decisionEvidence:l.decisionEvidence}:{})};delete g.landing;
  g.approach=rejoinMissedApproach(seed,g.pose,at);g.stage="Approach entry";
 }
 // Once the full aircraft and remaining exit geometry are clear, hand
 // the exact pose and path progress to ordinary shared Ground movement.
 // Legacy or high-speed exits retain their short verified timeline until
 // the existing taxi speed cap permits a continuous transfer.
 function transferExitToGround(t,g,at,elapsed){
  const l=g.landing,e=l.exit,path=exitGroundPath(e),s=exitPathProgress(e,elapsed),v=g.pose.groundSpeedKt*.514444;
  if(s>=path.length-1e-6||!liveGroundCanContinue(path,s,v,path.length))return false;
  const projected=livePose(path,s,v);
  if(distance(projected,g.pose)*1852>.1||Math.abs((projected.heading-g.pose.heading+540)%360-180)>.5)return false;
  // Do not hand over a moving pose whose stopping envelope would
  // conflict with another Ground vehicle or an existing Tower corridor.
  // Until this is possible the verified fixed exit remains protected.
  const envelope=liveStoppingShapes({id:t.id,modelId:t.modelId,pose:g.pose,path,s,v,end:path.length},origin);
  if(localVehicles().some(other=>other.id!==t.id&&liveShapesConflict(envelope,liveStoppingShapes(other,origin)))||
     localOwners().some(other=>other.id!==t.id&&liveShapesConflict(envelope,other.shapes??[])))return false;
  g.motion={s,v,end:path.length,kind:"exit ground",complete:false};g.stage="Runway clear · Ground";
  g.crossingYields=[];g.blocker=null;g.reason=null;paths.set(t.id,{stage:g.stage,path});
  return true;
 }
 function advanceLandings(...args){return measurePerformance("poe-phase-landing",()=>advanceLandingsImpl(...args));}
 function advanceLandingsImpl(at){
  const speedCommands=ctx.approachControlEnabled===false?new Map():coordinateFinalSpeeds(s);
  // Release actual ground occupancy before evaluating following finals
  // on the same simulated tick. No airborne pose is advanced twice.
  const ids=[...s.tails].sort((a,b)=>Number(record(a)?.groundPreview?.landing?.stage==="Final")-Number(record(b)?.groundPreview?.landing?.stage==="Final")||a.id-b.id).map(t=>t.id);
  for(const id of ids){
   const t=tailById(id),r=record(t),g=r?.groundPreview,l=g?.landing;
   if(l?.stage==="Runway clear"&&g.motion?.kind==="exit ground")continue;
   if(l?.stage==="Missed approach pending"&&t.phase==="Airborne"&&g.center?.stage==="Complete"){rejoinFromTower(t,r,g,l.lastAt);continue;}
   if(l?.stage==="Awaiting runway exit"&&t.phase==="Landing"){
    const scope=scopeFor(l.plan.airportId);
    if(scope&&ctx.runwayExitEnabled!==false&&at>=(l.exitRetryAt??0)){
     useScope(scope);l.exitRetryAt=at+15000;l.exitAttempts=(l.exitAttempts??0)+1;
     const traffic=rolloutTraffic(s,origin,l.plan,id,at,barriers),choice=selectRollout(t,r,g,at,traffic);
     if(choice){l.exit=choice.exit;l.rolloutDecision=choice.decision;l.stage="Runway exit";l.lastAt=at;g.stage=l.stage;delete l.exitReason;}
     else{l.exitReason="No clear forward mapped exit from stopped pose; retry in 15s";g.stage="Awaiting runway exit";}
    }
    continue;
   }
   if(!landingActive(l)||l.lastAt===at)continue;
   useScope(scopeFor(l.plan.airportId)??scopes[0]);
   if(g.approach?.stage!=="Complete"||t.phase!==(l.stage==="Runway clear"?"Taxi-in":["Landing roll","Runway exit"].includes(l.stage)?"Landing":"Airborne"))throw Error("Tower landing ownership mismatch");
   // A failed touchdown-time exit search is not a permanent decision.
   // Retry from the actual moving pose, preserving existing braking ramp.
   if(l.stage==="Landing roll"&&!l.exit&&l.plan.airportId===origin.id&&ctx.runwayExitEnabled!==false&&g.pose.groundSpeedKt>30&&l.lastAt>=(l.exitRetryAt??l.touchdownAt+5000)){
    l.exitRetryAt=l.lastAt+5000;l.exitAttempts=(l.exitAttempts??0)+1;
    const traffic=rolloutTraffic(s,origin,l.plan,id,l.lastAt,barriers),choice=selectRollout(t,r,g,l.lastAt,traffic);
    if(choice){l.exit=choice.exit;l.rolloutDecision=choice.decision;delete l.exitReason;}
   }
   if(l.exit&&["Landing roll","Runway exit","Runway clear"].includes(l.stage)){
    const now=l.lastAt;
    // At most one escalation while still on the straight rollout. Preserve
    // actual speed and pose; never replan an already-entered exit turn.
    if(l.stage==="Landing roll"&&l.rolloutDecision?.mode!=="Expedite Vacate"&&!(l.rolloutReplans>=1)&&now-(l.rolloutCheckedAt??l.touchdownAt)>=5000){
     l.rolloutCheckedAt=now;
     const traffic=rolloutTraffic(s,origin,l.plan,id,now,barriers),remaining=(l.exit.startedAt??l.touchdownAt)+(l.exit.clearMs??l.exit.durationMs)-now;
     if(rolloutUrgent(traffic,now,Math.max(0,remaining))){
      l.rolloutReplans=1;
      const next=selectRollout(t,r,g,now,traffic);
      if(next&&next.decision.predictedClearAt<now+remaining-1000&&next.exit.entrySpeedKt<=g.pose.groundSpeedKt){
       l.exit=next.exit;l.rolloutDecision={...next.decision,mode:"Expedite Vacate",reason:"Traffic increased; earlier verified exit from actual rollout pose"};
      }else l.rolloutDecision={...l.rolloutDecision,mode:"Expedite Vacate",reason:"Traffic increased; retained existing safe exit",...traffic};
     }
    }
    const e=l.exit,elapsed=at-(e.startedAt??l.touchdownAt),pose=exitPose(e,elapsed,l.plan.fieldFt);
    g.pose=pose;l.lastAt=at;releaseExitCrossings(e,pose,elapsed,origin,at);if(e.brake.version===1)l.brakeDeceleration=elapsed<e.brake.seconds*1000?progressiveBrakeAt(e.brake,elapsed/1000).deceleration:0;
    const wasClear=l.stage==="Runway clear";
    if(!wasClear){
     l.stage=elapsed>=e.brake.seconds*1000?"Runway exit":"Landing roll";g.stage=l.stage;
     const own=barriers.filter(b=>b.key===l.plan.key||e.crossingKeys?.includes(b.key));
     const clear=l.stage==="Runway exit"&&own.length&&l.plan.airportId===origin.id&&!liveRunwayIntrusion(pose,t.modelId,origin,barriers).length&&!liveShapesConflict(exitRemainingShapes(e,pose,elapsed,origin),own.map(b=>b.shape));
     if(clear){
      l.stage="Runway clear";l.vacatedAt=at;g.stage="Runway clear · exit corridor";delete g.motion;delete g.taxi;g.crossingYields=[];paths.delete(id);
      // Release Tower now, rather than at the end of the taxiway.
      if(elapsed>=e.durationMs){l.stage="Vacated";l.releaseAt=at;g.stage="Awaiting taxi-in";}
      else transferExitToGround(t,g,at,elapsed);
      event(id,"RUNWAY_VACATED",at);
      if(ctx.taxiInEnabled!==false){
       const tail=tailById(id),rr=record(tail),gg=rr?.groundPreview;
       if(gg?.landing?.stage==="Runway clear")admitRollingArrival(tail,rr,gg,at);
      }
      continue;
     }
    }
    if(elapsed>=e.durationMs){
     if(!wasClear){l.stage="Rollout unresolved";l.reason="Exit footprint not clear";g.stage=l.stage;}
     else{l.stage="Vacated";l.releaseAt=at;g.stage="Awaiting taxi-in";}
    }else if(wasClear)transferExitToGround(t,g,at,elapsed);
    continue;
   }
   // Final handoff does not itself guarantee a landing clearance. At the
   // modeled decision gate verify actual owners and physical ground boxes.
   const mappedLanding=l.plan.airportId===origin.id;
   const spacingReason=l.stage==="Final"?finalGoAroundReason(speedCommands.get(id)):null;
   if(spacingReason){l.stage="Go-around";l.goAroundAt=l.lastAt;l.reason=spacingReason;}
   if(l.stage==="Final"){
    const clearance=runwayIndex.clearance(s,l.plan,id,g.pose,mappedLanding?localOwners():runwayIndex.landing(s,l.plan.airportId),mappedLanding?localVehicles():[],mappedLanding?origin:null);
    l.clearance={...clearance,at:l.clearance?.granted===clearance.granted&&l.clearance?.reason===clearance.reason?l.clearance.at:l.lastAt};
    // stepLanding checks the actual 200ft AGL crossing; no automatic
    // go-around merely for occupancy at the earlier departure slot gate.
   }
   const speedCommand=l.stage==="Final"&&ctx.approachControlEnabled!==false?speedCommands.get(id)??retainFinalSpeedInstruction(l.speedInstruction??g.approach?.speedInstruction):null;
   const next=stepLanding(l,g.pose,at,speedCommand);g.landing={...next.landing,...(speedCommand?{speedInstruction:speedCommand}:{speedInstruction:null})};g.pose=next.pose;g.stage=next.landing.stage==="Final"?"Tower final":next.landing.stage;
   if(next.landing.stage==="Missed approach pending"&&g.center?.stage==="Complete"){rejoinFromTower(t,r,g,at);continue;}
   if(next.touchdown){
    event(id,"ON",at,{airportId:r.destinationId});
    const actual=record(tailById(id)).groundPreview;
    if(r.destinationId===origin.id&&ctx.runwayExitEnabled!==false){
     const currentTail=tailById(id),currentRecord=record(currentTail),traffic=rolloutTraffic(s,origin,actual.landing.plan,id,at,barriers);
     const choice=selectRollout(currentTail,currentRecord,actual,at,traffic);
     if(choice){actual.landing.exit=choice.exit;actual.landing.rolloutDecision=choice.decision;}
     else {actual.landing.exitReason="No verified clear mapped exit at touchdown; retry during rollout";actual.landing.exitRetryAt=at+5000;}
    }
   }
  }
  useScope(scopes[0]);
 }
 function advanceApproaches(...args){return measurePerformance("poe-phase-approach",()=>advanceApproachesImpl(...args));}
 function advanceApproachesImpl(at){
  const now=at-LIVE_STEP_MS;
  let arrivalEnvironment=null;
  const traffic=s.tails.flatMap(t=>{
   const r=record(t),g=r?.groundPreview,a=g?.approach;
   if(!approachActive(a)||a.lastAt>=at)return [];
   if(a.stage!=="Go-around"&&ctx.approachControlEnabled!==false&&(now-a.runwaySelectedAt>=APPROACH_RUNWAY_RECHECK_MS&&now-(a.runwayCheckedAt??a.runwaySelectedAt)>=APPROACH_RUNWAY_RECHECK_MS)){
    arrivalEnvironment??=ctx.environmentAt(now);
    g.approach=reassessApproachRunway(a,g.pose,route(r).destination,now,arrivalEnvironment,ctx.profile);
   }
   return [{id:t.id,modelId:t.modelId,pose:g.pose,approach:g.approach}];
  });
  if(!traffic.length)return;
  // Actual outbound owners only exist at the mapped home airport in this preview.
  // Pending handoffs are history for spacing, NOT completed landings or runway occupancy.
  const history=untrackedHandoffHistory(s,archive.handoffs);
  const occupied=[...runwayIndex.tower(s).map(o=>({id:o.id,key:String(o.airportId??origin.id)+":"+o.key})),...runwayIndex.landing(s).map(o=>({id:o.id,key:String(o.airportId)+":"+o.key}))];
  const commands=new Map(ctx.approachControlEnabled===false?[]:coordinateApproaches(traffic,history,occupied,at-LIVE_STEP_MS).map(x=>[x.id,x]));
  const granted=new Set(),speedCommands=ctx.approachControlEnabled===false?new Map():coordinateFinalSpeeds(s);
  for(const t of s.tails){const r=record(t),g=r?.groundPreview,a=g?.approach;if(!approachActive(a)||a.lastAt===at)continue;
   if(t.phase!=="Airborne"||t.airportId!=null||g.center?.stage!=="Complete")throw Error("Approach ownership mismatch");
   updateArrivalStand(t,r,at,"Approach",a.runway);
   const arrivalPlanMissing=integratedArrivalRequired(a.destinationId)&&!(r.arrivalStand?.status==="Reserved"&&r.arrivalStand.arrivalPlan?.runwayEnd===a.runway?.ident);
   const sequence=commands.get(t.id)??null,key=approachRunwayKey(a);
   let command=sequence?{...sequence.command,allowHandoff:sequence.command.allowHandoff&&!granted.has(key)}:null;
   const speedCommand=a.stage==="Final"&&ctx.approachControlEnabled!==false?speedCommands.get(t.id)??retainFinalSpeedInstruction(a.speedInstruction):null;
   if(speedCommand){
    const canAvoidHold=(speedCommand.recoverable||speedCommand.conflictInSeconds>30)&&!sequence?.currentLoss&&!a.runwayUnavailable;
    const restricted=sequence?.currentLoss||sequence?.wakeWait||a.runwayUnavailable;
    const speedIasKt=restricted&&Number.isFinite(command?.speedIasKt)?Math.min(command.speedIasKt,speedCommand.speedIasKt):speedCommand.speedIasKt;
    command={...command,speedIasKt,untilNm:speedIasKt===speedCommand.speedIasKt?speedCommand.untilNm:finalSpeedGate(speedIasKt),...(canAvoidHold?{hold:false}:{})};
   }
   // A missing gate/exit plan is an arrival-planning delay, not a reason
   // to fly repeated finals. Use the existing moving, bounded approach
   // hold before Final; an established Final still follows missed approach.
   if(arrivalPlanMissing)command={...command,allowHandoff:false,...(["Entry","Downwind","Base","Hold"].includes(a.stage)?{hold:true}:{})};
   let plan=null;
   if(landingEnabled){
    const near=a.stage==="Final"||(a.stage==="Base"&&a.points&&a.points.intercept);
    if(near){
     withScope(scopeFor(a.destinationId),()=>{
      plan=landingPlan(a,t.modelId,origin,barriers,ctx.environmentAt(now).runwayConditions?.[a.destinationId]??null);
      const sameAirport=a.destinationId===origin.id,owners=sameAirport?localOwners():runwayIndex.landing(s,a.destinationId),ground=sameAirport?localVehicles():[];
      // A departure already rolling/climbing may finish before the
      // incoming final reaches its decision gate. Never assume a waiting
      // aircraft will start. The final gate rechecks actual clearance.
      const deadline=finalSlotDeadline(plan,g.pose,now,plan?.vappIasKt,false,"committed");
      const sharing=owners.filter(o=>{
       if(!plan||o.key!==plan.key||o.ident!==plan.ident||!["Takeoff","Initial climb"].includes(o.stage))return false;
       const dep=tailById(o.id),z=dep&&record(dep)?.groundPreview?.tower;
       return !!z&&fitsArrivalSlot(z.rollAt+(z.plan.perf.seconds+z.plan.handoffSeconds)*1000,deadline);
      }).map(o=>o.id);
      const free=canReserveLanding(plan,t.id,owners.filter(o=>!sharing.includes(o.id)),ground.filter(v=>!sharing.includes(v.id)),sameAirport?origin:null);
      if(a.stage==="Final"&&plan){
       // Do not orbit solely because an earlier final/rollout owns the
       // runway now. Maintain the actual inbound gap; at 200ft AGL and
       // until touchdown recheck physical occupants and crossings.
       const gap=finalTrafficGap(s,a.destinationId,a.runway,g.pose,t.modelId,t.id);
       if(gap&&!(speedCommand?.leaderId===gap.id&&(speedCommand.recoverable||speedCommand.conflictInSeconds>30))){
        const speedIasKt=Math.min(170,command?.speedIasKt??170);
        command={...command,allowHandoff:false,hold:!!command?.hold||(a.alongNm??0)>=8.5&&(a.alongNm??Infinity)<=10,speedIasKt,untilNm:finalSpeedGate(speedIasKt)};
       }
      }else if(!free)command={...command,allowHandoff:false,hold:!!command?.hold};
     });
    }
   }
   if(a.stage==="Final"){
    const missed=finalGoAroundReason(speedCommands.get(t.id))??(sequence?.currentLoss?"Final separation loss":null)??(a.runwayUnavailable?"Arrival runway unavailable":null);
    // A predicted wake/merge delay is handled by speed first; an established
    // final cannot orbit. Actual loss or minimum handoff boundary remains a
    // missed approach, and Tower still checks the runway at its decision gate.
    if(command?.hold&&!missed)command={...command,hold:false};
    if(missed)command={...command,hold:false,allowHandoff:false,goAroundReason:missed};
   }
   const next=stepApproach(a,g.pose,at,command);
   if(a.stage==="Final"&&next.approach.stage==="Unresolved"&&landingEnabled)next.approach=beginApproachGoAround(next.approach,next.approach.reason);
   else if(arrivalPlanMissing&&next.approach.stage==="Unresolved")next.approach={...next.approach,reason:"Arrival plan unavailable; "+next.approach.reason};
   const appliedSpeed=Number.isFinite(command?.speedIasKt)&&(next.approach.stage==="Final"||next.approach.stage==="Complete")?{...speedCommand,speedIasKt:command.speedIasKt,untilNm:command.untilNm??finalSpeedGate(command.speedIasKt)}:null;
   g.approach={...next.approach,sequence,speedInstruction:appliedSpeed};g.pose=next.pose;
   if(g.approach.stage==="Complete"){granted.add(key);g.landingHandoff=makeLandingHandoff(g.approach,g.pose,at);g.stage="Awaiting Tower landing";if(landingEnabled&&plan){g.landing={...beginLanding(g.landingHandoff,plan,at),clearance:{granted:false,reason:"Awaiting actual runway clearance check",at}};g.stage="Tower final";}}
   else g.stage=g.approach.stage==="Go-around"?"Go-around":"Approach "+g.approach.stage.toLowerCase();
  }
 }
 function centerSnapshot(...args){return measurePerformance("poe-phase-center-control",()=>centerSnapshotImpl(...args));}
 function centerSnapshotImpl(at){
  if(ctx.centerControlEnabled===false)return null;
  const active=s.tails.flatMap(t=>{
   const r=record(t),g=r?.groundPreview,c=g?.center,d=g?.departure,z=g?.tower;
   if(c&&c.stage!=="Complete")return [{id:t.id,offAt:r.actual.OFF??r.ghost?.spawnAt,modelId:t.modelId,pose:g.pose,center:c,command:c.coordination?.command}];
   if(landingActive(g?.landing)&&g.pose.airborne)return [{id:t.id,offAt:r.actual.OFF??r.ghost?.spawnAt,modelId:t.modelId,pose:g.pose,fixed:true,verticalRateFpm:g.landing.verticalRateFpm??0}];
   if(approachActive(g?.approach))return [{id:t.id,offAt:r.actual.OFF??r.ghost?.spawnAt,modelId:t.modelId,pose:g.pose,fixed:true,verticalRateFpm:g.approach.verticalRateFpm??0}];
   if(d?.stage==="Climb")return [{id:t.id,offAt:r.actual.OFF??r.ghost?.spawnAt,modelId:t.modelId,pose:g.pose,fixed:true,verticalRateFpm:d.coordination?.command?.levelFt!=null?0:1700,targetAltitudeFt:d.targetAltitudeFt}];
   if(z?.stage==="Initial climb")return [{id:t.id,offAt:r.actual.OFF??r.ghost?.spawnAt,modelId:t.modelId,pose:g.pose,fixed:true,verticalRateFpm:z.plan.perf.climbFpm||0}];
   return [];
  });
  const centers=active.filter(a=>!a.fixed);
  if(!centers.length||at%CENTER_CONTROL_INTERVAL_MS!==0&&centers.every(a=>a.center.coordination))return null;
  return new Map(coordinateCenters(active,at).map(x=>[x.id,x]));
 }
 function advanceCenters(...args){return measurePerformance("poe-phase-center",()=>advanceCentersImpl(...args));}
 function advanceCentersImpl(at,commands){
  for(const t of s.tails){const r=record(t),g=r?.groundPreview,c=g?.center;if(!c||c.stage==="Complete"||c.lastAt===at)continue;
   if(t.phase!=="Airborne"||t.airportId!=null||g.departure?.stage!=="Complete")throw Error("Center ownership mismatch");
   const coordination=commands?.get(t.id)??c.coordination??null;
   const next=stepCenter(c,g.pose,at,coordination?.command);g.center={...next.center,coordination};g.pose=next.pose;
   if(g.center.descentStartedAt!=null){assignArrivalIntent(g,at,r,t);updateArrivalStand(t,r,at,"Top of descent",g.arrivalIntent?.runway); }
   else if(arrivalReservationDue(r,at,g.pose,g.center))updateArrivalStand(t,r,at,"Early arrival planning",g.arrivalIntent?.runway);
   if(g.center.stage==="Complete")finishCenter(g,at,r,t);else g.stage="Center "+g.center.stage.toLowerCase();
  }
 }
 function finishDeparture(t,r,g,at){
  g.centerHandoff=makeCenterHandoff({tail:t,record:r,departure:g.departure,pose:g.pose,at,coordination:g.departure.coordination});
  g.stage="Awaiting Center";
  if(centerEnabled){g.center=beginCenter(g.centerHandoff,route(r).destination,t.modelId,at);if(g.center.stage==="Complete")finishCenter(g,at,r,t);else g.stage="Center "+g.center.stage.toLowerCase();}
 }
 function advanceDepartures(...args){return measurePerformance("poe-phase-departure",()=>advanceDeparturesImpl(...args));}
 function advanceDeparturesImpl(at){
  // Snapshot before any aircraft moves this tick; fixed Tower climbers
  // and missed aircraft retain their own movement authority.
  const traffic=s.tails.flatMap(t=>{
   const r=record(t),g=r?.groundPreview,d=g?.departure,z=g?.tower,l=g?.landing,a=g?.approach;
   if(l?.stage==="Go-around"||!l&&a?.stage==="Go-around"){
    const rw=l?.plan??a.runway,fieldFt=l?.plan.fieldFt??a.fieldFt;
    return [{id:t.id,modelId:t.modelId,offAt:r.actual.OFF??r.ghost?.spawnAt,pose:g.pose,fixed:true,missed:true,runwayHeading:rw.heading,climbFpm:1800,targetAltitudeFt:fieldFt+MISSED_CIRCUIT_AGL_FT}];
   }
   if(d?.stage==="Climb")return [{id:t.id,modelId:t.modelId,offAt:r.actual.OFF??r.ghost?.spawnAt,pose:g.pose,performanceVersion:pinnedPerformanceVersion(d),targetAltitudeFt:d.targetAltitudeFt,runwayHeading:z?.plan.heading,runwayIdent:z?.plan.ident,command:d.coordination?.command}];
   if(g?.center&&g.center.stage!=="Complete")return [{id:t.id,modelId:t.modelId,offAt:r.actual.OFF??r.ghost?.spawnAt,pose:g.pose,fixed:true,climbFpm:g.center.verticalRateFpm??(g.center.stage==="Descent"?-1800:g.center.stage==="Climb"?1700:0)}];
   if(landingActive(g?.landing)&&g.pose.airborne)return [{id:t.id,modelId:t.modelId,offAt:r.actual.OFF??r.ghost?.spawnAt,pose:g.pose,fixed:true,climbFpm:g.landing.verticalRateFpm??0}];
   if(approachActive(g?.approach))return [{id:t.id,modelId:t.modelId,offAt:r.actual.OFF??r.ghost?.spawnAt,pose:g.pose,fixed:true,climbFpm:g.approach.verticalRateFpm??0}];
   if(z?.stage==="Initial climb")return [{id:t.id,modelId:t.modelId,offAt:r.actual.OFF??r.ghost?.spawnAt,pose:g.pose,fixed:true,fixedTower:true,climbFpm:z.plan.perf.climbFpm}];
   return [];
  });
  const commands=new Map(coordinateDepartures(traffic,at-LIVE_STEP_MS).map(x=>[x.id,x]));
  const fixedConflicts=fixedMissedConflicts(traffic);
  for(const t of s.tails){
   const tower=record(t)?.groundPreview?.tower;
   if(tower){const conflict=fixedConflicts.get(t.id);if(conflict)tower.missedConflict=conflict;else if(tower.missedConflict)delete tower.missedConflict;}
  }
  for(const t of s.tails){
   const r=record(t),g=r?.groundPreview,d=g?.departure;if(d?.stage!=="Climb")continue;
   if(t.phase!=="Airborne"||t.airportId!=null||g.tower?.stage!=="Handoff")throw Error("Departure ownership mismatch");
   const coordination=commands.get(t.id);
   const next=stepDeparture(d,g.pose,t.modelId,at,coordination?.command);g.departure={...next.departure,coordination};g.pose=next.pose;
   if(next.departure.stage==="Complete")finishDeparture(t,r,g,at);
   else g.stage=coordination?.command?.headingDeg!=null?"Departure vector":coordination?.command?.levelFt!=null?"Departure level-off":"Departure climb";
  }
 }
 function advance(...args){return measurePerformance("poe-phase-lifecycle-advance",()=>advanceImpl(...args));}
 function advanceImpl(at){if(s.queue[0]?.at<=at)s=lifecycle.advance(s,at);else s.cursor=at;}
 function event(...args){return measurePerformance("poe-phase-lifecycle-event",()=>eventImpl(...args));}
 function eventImpl(id,kind,at,extra={}){
  const t=tailById(id);s=lifecycle.apply(s,{tailId:id,flightKey:t.flightKey,kind,at,...extra});
 }
 function build(t,g){
  const reverse=g.stage==="Pushback",points=reverse?g.reverse:g.taxi?.points;
  if(!points)return;
  try{
   if(!reverse){const max=fleetById.get(t.id)?.maxTaxiSpeedKt;if(max!=null)g.taxi.maxTaxiSpeedKt=max;}
   const path=liveGroundPath(points,t.modelId,reverse?g.speedKt:g.taxi.speedKt,reverse,false,g.taxi?.maxTaxiSpeedKt??null),limit=liveRunwayLimit(path,barriers,origin,reverse?null:g.taxi.runwayEnd);
   g.live=true;g.pose=livePose(path,0);g.motion={s:0,v:0,end:limit.distance,kind:limit.kind,complete:false};g.blocker=null;g.crossingYields=[];
   if(limit.distance<.1||reverse&&limit.kind!=="pushback complete"){g.stage="Blocked";g.reason=limit.kind;delete g.motion;return;}
   paths.set(t.id,{stage:g.stage,path});
  }catch(e){g.stage="Blocked";g.reason=String(e?.message||e);delete g.motion;}
 }
 function ensurePath(t,g){
  const old=paths.get(t.id);if(old&&old.stage===g.stage)return old.path;
  const path=liveGroundPreviewPath(t,g);
  paths.set(t.id,{stage:g.stage,path});return path;
 }
 function admitRollingArrival(t,r,g,now){
  const plan=prepareRollingTaxiIn(ctx,s,t,r,now,barriers,localVehicles(),localOwners());
  if(!plan)return false;
  r.arrivalStand=groundArrivalReservation(r,t,plan.stand,now);
  const {path,limit,motionStart,...snapshot}=plan;
  g.taxiIn={...snapshot,assignedAt:now};g.landing.stage="Vacated";g.landing.releaseAt=now;g.landing.lastAt=now;
  g.stage="Taxi-in";g.motion={...motionStart,end:limit.distance,kind:limit.kind,complete:false};g.blocker=null;g.crossingYields=[];g.reason=null;g.towerWait=null;delete g.rollingTaxiInRetryAt;delete g.taxiInRetryAt;
  paths.set(t.id,{stage:g.stage,path});return true;
 }
 function prepareGround(...args){return measurePerformance("poe-phase-ground-prepare",()=>prepareGroundImpl(...args));}
 function prepareGroundImpl(now){
  updateTowService(s,origin.id,now);
  for(const id of local().map(t=>t.id)){
   const t=tailById(id),g=record(t)?.groundPreview,service=g?.tugService;
   if(!service||!departureTugWaiting(g)||now<service.until)continue;
   if(service.stage==="Coupling tug"){service.stage="Pushback";delete service.until;}
   else releaseDepartureTug(t,g,now);
  }
  if(ctx.taxiInEnabled!==false)for(const t of local()){
   const r=record(t),g=r?.groundPreview;
   if(t.phase!=="Taxi-in"||g?.taxiIn)continue;
   if(g?.landing?.stage==="Runway clear"&&now>=(g.rollingTaxiInRetryAt??0)){
    if(admitRollingArrival(t,r,g,now))continue;
    // A real obstruction, missing stand or unverified join may still
    // require a stop; keep the already protected fallback trajectory.
    g.rollingTaxiInRetryAt=now+5000;
   }
   if(g?.landing?.stage!=="Vacated"||now<(g.taxiInRetryAt??0))continue;
   const plan=prepareProgressiveTaxiIn(ctx,s,t,r,now,barriers,localVehicles());
   if(!plan){releaseInvalidArrivalStand(r,now);g.stage="Taxi-in waiting stand";g.reason="No compatible free stand with a verified forward route";g.taxiInRetryAt=now+TAXI_IN_RETRY_MS;continue;}
   r.arrivalStand=groundArrivalReservation(r,t,plan.stand,now);
   const {path,limit,...snapshot}=plan;g.taxiIn={...snapshot,assignedAt:now};g.stage="Taxi-in";g.motion={s:0,v:0,end:limit.distance,kind:limit.kind,complete:false};g.blocker=null;g.crossingYields=[];g.reason=null;g.towerWait=null;delete g.taxiInRetryAt;paths.set(t.id,{stage:g.stage,path});
  }
  // Generate only current requests. No pre-reservation of later movements.
  for(const t of local()){
   const r=record(t);if(!r||t.phase!=="Ready for departure"||now<r.scheduled||s.groundTows?.[t.id])continue;
   const parked=(s.parkedStands??s.initialStands)[t.id],previous=r.groundPreview;
   if(previous&&(!departurePlanRetryEligible(t,r,parked)||now<(previous.departureRetryAt??0)||rootCtx.dynamicActivation===true&&blockedDepartureExpired(t,r,parked,now,route(r))))continue;
   if(rootCtx.dynamicActivation){const wait=activationDepartureWait(s,r,t,scopeIndex);if(wait){r.activationWait=wait;continue;}delete r.activationWait;}
   r.flightPlan??=selectFlightPlan(route(r),t.flightKey,t.modelId,now);
   recordDeliveryDecision(r,now);
   if(r.flightPlan.status==="Blocked"){r.groundPreview={stage:"Blocked",live:true,reason:r.flightPlan.reason};continue;}
   countPerformance("poe-departure-plan-attempts");
   const g=measurePerformance("poe-detail-departure-plan",()=>prepareProgressiveGround(ctx,route(r),t.modelId,parked,now,departureLoad(t.id)));
   r.groundPreview=g;
   if(g.stage==="Blocked"){
    g.departureSource=ctx.data?.source??"legacy-mapped";
    if(departurePlanRetryEligible(t,r,parked))g.departureRetryAt=now+DEPARTURE_PLAN_RETRY_MS;
   }else build(t,g);
   if(g.stage==="Pushback"&&g.motion)beginDepartureTug(g,now);
   // A returning tail must depart from the actual retained on-block pose.
   // Reject an inconsistent route rather than resetting its heading or position.
   if(s.turnaroundMode===ACTUAL_TURNAROUND&&r.turnaround?.previousFlightKey){
    const parked=s.parkedStands[t.id];
    if(parked?.position){
     const pose={...parked.position,heading:parked.heading,groundSpeedKt:0,airborne:false};
     if(g.stage!=="Blocked"&&(!g.pose||distance(g.pose,pose)*1852>.1||Math.abs((g.pose.heading-pose.heading+540)%360-180)>5)){
      g.stage="Blocked";g.reason="Departure route does not match actual on-block pose";delete g.motion;delete g.tugService;paths.delete(t.id);
     }
     if(g.stage==="Blocked")g.pose=pose;
    }
   }
  }
  let vehicles=local().flatMap(t=>{
   const tow=towVehicle(s,t);if(tow)return [tow];
   const r=record(t),g=r?.groundPreview,stand=(s.parkedStands??s.initialStands)[t.id],pose=g?.pose||(stand?.position&&{...stand.position,heading:stand.heading,groundSpeedKt:0});
   const model=getAircraft(t.modelId);if(!pose||!Number.isFinite(pose.heading)||!Number.isFinite(model?.lengthM)||!Number.isFinite(model?.wingspanM))return [];
   const m=g?.landing&&!g?.taxiIn&&g?.motion?.kind!=="exit ground"?null:g?.motion,active=m&&!m.complete&&!departureTugWaiting(g);
   if(active&&r&&groundClearanceKind(g))prepareGroundClearance(r,g,origin.id,now);
   return [{id:t.id,modelId:t.modelId,pose,runwayClear:m?.kind==="exit ground",priority:Math.max(r?.scheduled??Infinity,t.readyAt??Infinity),...(active?{path:ensurePath(t,g),s:m.s,v:m.v,end:m.end,crossingYields:g.crossingYields||[]}:{})}];
  });
  // One current runway ownership snapshot per preparation pass. Only an
  // actual new crossing, line-up or takeoff grant changes these owners here.
  let owners=localOwners();
  // Tower grants a complete mapped crossing before considering new line-ups.
  // Existing owners retain protection; independent transverse crossing
   // corridors may share one runway. All other runway grants remain exclusive.
  if(towerEnabled){
   const requests=local().filter(t=>{const g=record(t)?.groundPreview;return g?.stage==="Awaiting runway crossing"&&g.motion?.complete;})
    .sort((a,b)=>(record(a).groundPreview.crossingRequestedAt??now)-(record(b).groundPreview.crossingRequestedAt??now)||a.id-b.id);
   for(const t of requests){
    const g=record(t).groundPreview;contactCrossingTower(g,now);
     const path=ensurePath(t,g),plan=crossingPlan(path,g.motion,barriers,origin,g.taxiIn?null:g.taxi.runwayEnd);
    if(!plan){g.towerWait="Runway crossing geometry not verified";continue;}
    const blocker=crossingGrantBlocker(plan,owners,vehicles,t.id,origin);
     if(blocker){g.towerWait=blocker.reason;g.crossingClearanceBlocker=blocker.id??null;continue;}
     delete g.crossingClearanceBlocker;
    g.crossing={plan,grantedAt:now};g.crossingContact.next=null;g.stage="Runway crossing";g.towerWait=null;g.reason=null;
    g.motion={...g.motion,end:plan.end,kind:"runway crossing",complete:false};g.crossingYields=[];
    paths.set(t.id,{stage:g.stage,path});
    vehicles=vehicles.map(v=>v.id===t.id?{...v,path,s:g.motion.s,v:0,end:plan.end,crossingYields:[]}:v);
    owners=localOwners();
   }
  }
  // Only native airports with an actual local outbound need this read-only
  // approach forecast. It is refreshed deterministically in checkpoint state.
  if(ctx.data?.source==="x-plane-apt.dat"&&local().some(t=>["Taxi route ready","Taxi-out","Holding point","Line-up","Line-up ready"].includes(record(t)?.groundPreview?.stage)))measurePerformance("poe-detail-pattern-windows",()=>refreshPatternWindows(s,origin,now));
  // Tower accepts actual stopped holding requests. A same-direction
  // follower may line up behind existing owners only on a verified clear path.
  if(towerEnabled){
   const requests=towerQueue(local().flatMap(t=>{
    const r=record(t),g=r?.groundPreview;
    return t.phase==="Holding point"&&g?.motion?.complete&&!g.tower?[{id:t.id,holdingAt:t.phaseAt,scheduled:r.scheduled}]:[];
   }));
   for(const request of requests){
    const t=tailById(request.id),r=record(t),g=r.groundPreview,key=physicalRunway(g.taxi?.runwayEnd);
    r.towerContactAt??=now;
    if(owners.some(o=>o.key===key&&o.ident!==g.taxi?.runwayEnd)){g.towerWait="Opposite runway direction";continue;}
    const path=ensurePath(t,g),plan=towerPlan(ctx,route(r),t,g,path,barriers,now);
    if(!plan){g.towerWait="Runway geometry / performance not verified";continue;}
    const preceding=owners.filter(o=>o.key===plan.key&&["Landing roll","Runway exit"].includes(o.stage));
    const conditional=preceding.filter(o=>lineUpBehindExit(plan,o));
    const wake=Math.max(runwayIndex.departureWake(s,plan,t.modelId),runwayIndex.arrivalWake(s,origin.id,plan,t.modelId));
    const lineSeconds=lineUpSeconds(t,g,path,plan);
    const readyAt=Math.max(now+lineSeconds*1000,wake,...conditional.map(o=>o.vacateAt));
    const window=arrivalWindow(s,origin,plan,t.id,now,readyAt+plan.handoffSeconds*1000+plan.perf.seconds*1000,barriers,"lineup");
    g.arrivalWindow=window;
    if(!window.allowed){g.towerWait=window.source==="Missed approach corridor"?"Go-around priority":"Arrival window insufficient";continue;}
    // Do not admit a second departure against the same future final slot.
    if(window.finalSlots?.length&&owners.some(o=>o.key===plan.key&&["Line-up","Line-up ready","Takeoff","Initial climb"].includes(o.stage))||!towerCanLineUp(plan,departureSlotOwners(owners,window,plan),vehicles,t.id,origin,conditional.map(o=>o.id))){g.towerWait="Runway corridor occupied";continue;}
    event(t.id,"LINE_UP",now);
    const current=record(tailById(t.id)).groundPreview;
    current.tower={stage:"Line-up",grantedAt:now,plan,...(window.finalSlots?.length?{arrivalSlotIds:window.finalSlots}:{}),...(conditional.length?{conditionalLandingIds:conditional.map(o=>o.id),arrivalWindow:window}: {})};current.stage="Line-up";current.towerWait=null;current.reason=null;
    current.motion={...current.motion,end:plan.lineEnd,kind:"line-up",complete:false};
    paths.set(t.id,{stage:"Line-up",path});
    vehicles=vehicles.map(v=>v.id===t.id?{...v,path,s:current.motion.s,v:0,end:plan.lineEnd,crossingYields:[]}:v);
    owners=localOwners();
   }
  }
  // Line-up completion is NOT a takeoff clearance. Revalidate the runway
  // direction, preceding traffic, wake timer and actual braking envelopes.
  if(towerEnabled){
   for(const own of owners.filter(o=>o.stage==="Line-up ready").sort((a,b)=>a.grantedAt-b.grantedAt||a.id-b.id)){
    const t=tailById(own.id),r=record(t),g=r.groundPreview,z=g.tower,rr=route(r);
    const runway=airportRunwayCandidates(rr.origin,bearing(rr.origin,rr.destination),"departure",ctx.environmentAt(now),ctx.profile,t.modelId).find(q=>q.ident===z.plan.ident);
    const wakeUntil=Math.max(runwayIndex.departureWake(s,z.plan,t.modelId),runwayIndex.arrivalWake(s,origin.id,z.plan,t.modelId));
    g.wakeUntil=wakeUntil;
    g.arrivalWindow=arrivalWindow(s,origin,z.plan,t.id,now,now+(z.plan.perf.seconds+z.plan.handoffSeconds)*1000,barriers);
    g.towerWait=runway?towerTakeoffWait(z.plan,departureSlotOwners(owners,g.arrivalWindow,z.plan),vehicles,t.id,origin,now,wakeUntil):"Runway direction unavailable";
    if(!g.arrivalWindow.allowed&&g.arrivalWindow.source==="Missed approach corridor")g.towerWait="Go-around priority";
    else if(!g.towerWait&&!g.arrivalWindow.allowed)g.towerWait="Arrival window insufficient";
    if(g.towerWait)continue;
    z.stage="Takeoff";z.rollAt=now;g.stage="Takeoff";g.reason=null;
    owners=localOwners();
   }
  }
  const active=vehicles.some(v=>v.path)||owners.length>0||activeGroundTows(s).some(j=>j.airportId===origin.id)||local().some(t=>departureTugWaiting(record(t)?.groundPreview));
  return {owners,vehicles,active};
 }

 // Ground may use a genuinely open departure window, but never issue a
 // runway clearance. Estimate the complete actual mapped taxi, line-up,
 // roll and initial-climb duration using the existing movement functions.
 function departureTrafficWindows(vehicles,owners,now){
  const allowed=new Set();
  if(ctx.data?.source!=="x-plane-apt.dat"||!towerEnabled)return allowed;
  const patterns=s.tails.flatMap(t=>{
   const r=record(t),g=r?.groundPreview,f=patternWindowCurrent(g,now);
   return t.phase==="Airborne"&&r?.destinationId===origin.id&&f?[{...f,id:t.id}]:[];
  });
  if(!patterns.length)return allowed;
  // Do not open a speculative window while there is another actual
  // Tower owner at this airport. Actual independent movements stay live.
  if(owners.length)return allowed;
  const usedRunways=new Set();
  for(const v of [...vehicles].sort((a,b)=>(a.priority??Infinity)-(b.priority??Infinity)||a.id-b.id)){
   const t=tailById(v.id),r=t&&record(t),g=r?.groundPreview;
   if(!v.path||v.path.reverse||v.towAttached||!["Taxi route ready","Taxi-out"].includes(g?.stage)||g.motion?.kind!=="holding point"||g.crossing||g.crossingContact?.controller==="Tower")continue;
   const ident=g.taxi?.runwayEnd,key=physicalRunway(ident);
   const relevant=patterns.filter(p=>p.runway!==ident&&physicalRunway(p.runway)===key);
   if(!key||usedRunways.has(key)||!relevant.length)continue;
   // The opportunity may not assume another physical aircraft will move.
   const remaining=liveSweep(v.path,v.s,v.end,origin,true);
   if(vehicles.some(o=>o.id!==v.id&&liveShapesConflict(remaining,liveStoppingShapes(o,origin))))continue;
   const cached=g.departureWindowForecast,routeAt=g.routeComputedAt??null,recoveryAt=g.lastRecovery?.at??null;
   let forecast=cached;
   if(!cached||cached.ident!==ident||cached.end!==v.end||cached.routeAt!==routeAt||cached.recoveryAt!==recoveryAt||v.s+1e-6<cached.progress||now-cached.checkedAt>=PATTERN_WINDOW_RECHECK_MS){
    forecast={checkedAt:now,ident,end:v.end,progress:v.s,routeAt,recoveryAt,clearAt:null};
    try{
     const hold={...g,motion:{...g.motion,s:v.end,v:0,complete:true,kind:"holding point"}};
     const plan=towerPlan(ctx,route(r),t,hold,v.path,barriers,now);
     if(plan&&towerCanLineUp(plan,owners,vehicles,t.id,origin)){
      let mover={...v,crossingYields:[]},seconds=0;
      for(;seconds<600&&!mover.complete;seconds++){
       mover=stepLiveGround([mover],origin)[0];
       if(mover.v<1e-6&&mover.movedM<1e-6&&!mover.complete)break;
      }
      if(mover.complete){
       const wake=Math.max(runwayIndex.departureWake(s,plan,t.modelId),runwayIndex.arrivalWake(s,origin.id,plan,t.modelId));
       const readyAt=Math.max(now+(seconds+lineUpSeconds(t,hold,v.path,plan)+20)*1000,wake);
       forecast.clearAt=readyAt+(plan.perf.seconds+plan.handoffSeconds+5)*1000;
       forecast.taxiSeconds=seconds;forecast.runwayShapes=plan.shapes;
      }
     }
    }catch{}
    g.departureWindowForecast=forecast;
   }
   // Add elapsed time since the snapshot as a conservative allowance for
   // movement delays; then re-evaluate all actual inbound windows.
   const clearAt=Number.isFinite(forecast.clearAt)?forecast.clearAt+Math.max(0,now-forecast.checkedAt):null;
   if(clearAt!=null&&Array.isArray(forecast.runwayShapes)&&arrivalWindow(s,origin,{ident,key,shapes:forecast.runwayShapes},t.id,now,clearAt,barriers,"lineup").allowed){
    // One prospective departure per physical runway and only its actual
    // conflicting arrival pairs; do not exempt unrelated inbound routes.
    usedRunways.add(key);for(const p of relevant)allowed.add(p.id+":"+t.id);
   }
  }
  return allowed;
 }

 function moveGround(...args){return measurePerformance("poe-phase-ground-move",()=>moveGroundImpl(...args));}
 function moveGroundImpl(now,{owners,vehicles,active}){
  // The inactive branch previously created stationary vehicle projections
  // only to return an empty proposal list. No grants or moves occur here.
  if(!active)return [];
  const corridors=owners.map(o=>{
   if(!["Landing final","Go-around"].includes(o.stage))return o;
   const admittedIds=owners.filter(d=>d.stage==="Line-up"&&d.key===o.key&&d.ident===o.ident&&record(tailById(d.id))?.groundPreview?.tower?.arrivalSlotIds?.includes(o.id)).map(d=>d.id);
   // An airborne final's runway reservation is not an actual parked/rolling
   // aircraft. A verified ordinary taxi-to-hold segment must be able to
   // finish at its geometrically clear endpoint. Only the optional .35m
   // numerical reserve is exempted, never the hard 5m swept footprint,
   // actual stopping envelopes, runway intrusion checks or other owners.
   const reserveExemptIds=o.stage==="Landing final"?vehicles.filter(v=>{
    const g=record(tailById(v.id))?.groundPreview;
    return v.path&&!v.path.reverse&&!v.towAttached&&["Taxi route ready","Taxi-out"].includes(g?.stage)&&g.motion?.kind==="holding point"&&v.end===g.motion.end&&Number.isFinite(v.end)&&physicalRunway(g.taxi?.runwayEnd)===o.key&&!g.crossing&&g.crossingContact?.controller!=="Tower"&&!liveRunwayIntrusion(livePose(v.path,v.end),v.modelId,origin,barriers).length;
   }).map(v=>v.id):[];
   return {...o,admittedIds,reserveExemptIds};
  });
  // Forecast restrictions affect only ordinary Ground movement; the
  // existing actual Tower owner list and runway grants are unchanged.
  const departBefore=active?measurePerformance("poe-detail-departure-window",()=>departureTrafficWindows(vehicles,owners,now)):new Set();
  const exitProtection=active?measurePerformance("poe-detail-exit-protection",()=>arrivalExitGroundCorridors(s,origin,ctx.data,vehicles,owners,now,departBefore)):[];
  // Named junction holds are Ground-only; never add a new stop command
  // inside an already-authorized Tower crossing or line-up.
  const groundVehicles=vehicles.map(v=>{const g=record(tailById(v.id))?.groundPreview;return {...v,junctionHoldEligible:!!g&&["Taxi route ready","Taxi-out","Taxi-in"].includes(g.stage)&&g.crossingContact?.controller!=="Tower"&&!g.crossing};});
  const opposingProtection=active?measurePerformance("poe-detail-opposing-arrival",()=>opposingArrivalTaxiCorridors(s,origin,ctx.data,groundVehicles,now,departBefore)):[];
  const departureOpposingProtection=measurePerformance("poe-detail-opposing-departure",()=>opposingDepartureTaxiCorridors(s,origin,ctx.data,groundVehicles));
  const choices=active?measurePerformance("poe-detail-ground-step",()=>stepLiveGround(groundVehicles,origin,[...corridors,...exitProtection,...opposingProtection,...departureOpposingProtection],ctx.data)):[],end=now+LIVE_STEP_MS;
  for(const x of choices)if(x.deadlockRecovery==="priority")s.groundRecovery.priority++;
  for(const x of choices){
   if(applyTowGroundChoice(s,x,origin,barriers,end))continue;
   if(!x.path)continue;
   const t=tailById(x.id),r=record(t),g=r.groundPreview;
   // Commit Ground clearance from the accepted AFC proposal before OUT or pose.
   if(groundClearanceKind(g))authorizeGroundProposal(r,g,origin.id,now,x);
   if(x.movedM>EPS&&r.actual.OUT==null&&!g.taxiIn&&g.motion?.kind!=="exit ground")event(t.id,"OUT",now,{mode:g.mode});
   const currentRecord=record(tailById(x.id)),current=currentRecord.groundPreview;
   if(x.movedM>EPS&&current.stage!=="Runway crossing"&&current.motion?.kind!=="line-up"&&current.motion?.kind!=="exit ground"){
    const kind=current.stage==="Pushback"?"pushback":current.taxiIn?"taxiIn":["Taxi route ready","Taxi-out"].includes(current.stage)?"taxiOut":null;
    if(kind&&current.crossingContact?.controller!=="Tower"){currentRecord.atcGround??={};currentRecord.atcGround[kind]??=now;}
   }
   if(current.stage==="Pushback"&&x.movedM>EPS&&current.actualStartedAt==null)current.actualStartedAt=now;
   current.pose=current.taxiIn||current.motion?.kind==="exit ground"?{...x.pose,airborne:false,aglFt:0,altitudeFt:current.landing.plan.fieldFt}:x.pose;current.lastStepM=x.movedM;current.lastStepAt=end;current.runwayIntrusion=liveRunwayIntrusion(x.pose,t.modelId,origin,barriers).filter(k=>!(current.tower?.stage==="Line-up"&&k===current.tower.plan.key)&&!(current.stage==="Runway crossing"&&k===current.crossing?.plan.key));
   if(current.runwayIntrusion.length)throw Error("POE runway protection violated by aircraft "+t.id+" at "+new Date(end).toISOString()+" ("+current.runwayIntrusion.join(",")+")");
   current.motion={...current.motion,s:x.s,v:x.v,complete:!!x.complete};current.blocker=x.blocker??null;current.reason=typeof x.blocker==="string"&&x.blocker.startsWith("arrival-exit:")?"Ground hold for arrival exit":typeof x.blocker==="string"&&(x.blocker.startsWith("opposing-taxi:")||x.blocker.startsWith("opposing-departure:"))?"Ground hold for opposing taxi traffic":x.reason??null;current.crossingYields=x.crossingYields||[];
   if(x.deadlockRecovery==="priority")current.lastRecovery={kind:"priority",at:end,members:x.recoveryMembers};
   if(current.stage==="Taxi route ready"&&x.movedM>EPS){current.stage="Taxi-out";const cached=paths.get(t.id);if(cached)cached.stage="Taxi-out";}
  }
  return choices;
 }
 function releaseDepartureTug(t,g,end){
  const r=record(t),done=completeProgressivePushback(ctx,route(r),t.modelId,g,end,g.pose,departureLoad(t.id));
  done.pose=g.pose;done.live=true;done.endsAt=end;delete done.motion;delete done.tugService;
  event(t.id,"PUSHBACK_COMPLETE",end);
  const actual=tailById(t.id);record(actual).groundPreview=done;
  paths.delete(t.id);if(done.stage==="Taxi route ready")build(actual,done);
 }
 function finishGround(...args){return measurePerformance("poe-phase-ground-finish",()=>finishGroundImpl(...args));}
 function finishGroundImpl(choices,end){
  for(const x of choices.filter(x=>x.path&&x.complete)){
   if(s.groundTows?.[x.id])continue;
   const t=tailById(x.id),r=record(t),g=r.groundPreview;
   endGroundClearance(r,end,g.motion.kind);
   if(g.stage==="Pushback"){
    // Final crawl reaches the endpoint with zero speed; release uses the actual pose.
    const path=ensurePath(t,g);
    if(path.length-g.motion.s>EPS){g.stage="Blocked";g.reason="Incomplete pushback release";continue;}
    if(g.tugService)finishDepartureTugPush(g,end);else releaseDepartureTug(t,g,end);
   }else if(g.motion.kind==="exit ground"){
    if(liveRunwayIntrusion(g.pose,t.modelId,origin,barriers).length)throw Error("Ground exit ended inside runway protection");
    g.landing.stage="Vacated";g.landing.releaseAt=end;g.landing.lastAt=end;g.stage="Awaiting taxi-in";delete g.motion;paths.delete(t.id);
   }else if(g.motion.kind==="runway crossing"&&g.crossing){
    if(liveRunwayIntrusion(g.pose,t.modelId,origin,barriers).length)throw Error("Crossing release inside runway protection");
    const c=g.crossing,path=ensurePath(t,g),next=g.taxiIn?taxiInLimit(path,barriers,origin,c.plan.end):c.plan.next;
    g.crossingHistory??=[];g.crossingHistory.push({runway:c.plan.key,grantedAt:c.grantedAt,clearedAt:end,from:c.plan.from,to:c.plan.end});
    const nextContact=nextCrossingContact(path,c.plan,next,barriers,origin,g.taxiIn?null:g.taxi.runwayEnd);
     completeCrossingContact(g,end,nextContact);
     delete g.crossing;g.towerWait=null;g.reason=null;g.blocker=null;g.crossingYields=[];
    g.stage=g.taxiIn?"Taxi-in":"Taxi-out";g.motion={...g.motion,end:next.distance,kind:next.kind,complete:false};paths.set(t.id,{stage:g.stage,path});
   }else if(g.taxiIn&&g.motion.kind==="on-block"){
    const stand=g.taxiIn.stand,path=ensurePath(t,g);
    if(g.motion.v>EPS||path.length-g.motion.s>EPS||distance(g.pose,stand.position)*1852>.1||liveRunwayIntrusion(g.pose,t.modelId,origin,barriers).length)throw Error("Invalid actual on-block pose");
    g.taxiIn.completedAt=end;g.stage="On-block";g.reason=null;
    if(r.arrivalStand?.status==="Reserved")r.arrivalStand={...r.arrivalStand,status:"Occupied",occupiedAt:end};
    s.parkedStands[t.id]={...stand,position:{lat:g.pose.lat,lng:g.pose.lng},heading:g.pose.heading};paths.delete(t.id);
    event(t.id,"IN",end,{airportId:r.destinationId});
   }else if(g.motion.kind==="line-up"&&g.tower?.stage==="Line-up"){
    g.tower.stage="Line-up ready";g.tower.linedUpAt=end;g.stage="Line-up ready";g.reason=null;g.towerWait="Awaiting takeoff clearance";
   }else if(g.motion.kind==="holding point"){
    g.stage="Holding point";g.reason=null;if(towerEnabled)r.towerContactAt??=end;event(t.id,"HOLDING_POINT",end);
   }else{g.stage=g.motion.kind==="runway crossing required"?"Awaiting runway crossing":"Blocked";g.reason=g.motion.kind;if(g.stage==="Awaiting runway crossing"){g.crossingRequestedAt=end;g.towerWait="Awaiting runway crossing clearance";if(towerEnabled)contactCrossingTower(g,end);}}
  }
 }
 function finishTower(...args){return measurePerformance("poe-phase-tower-finish",()=>finishTowerImpl(...args));}
 function finishTowerImpl(owners,end){
  // A Tower roll starts only after actual line-up completion. The
  // granted swept corridor stays reserved through the initial climb.
  for(const id of owners.map(o=>o.id)){
   const t=tailById(id),g=record(t)?.groundPreview,z=g?.tower;
   if(z?.stage==="Takeoff"&&z.rollAt<end){
    const elapsed=(end-z.rollAt)/1000;
    g.pose=towerRollPose(z.plan,elapsed);
    if(elapsed>=z.plan.perf.seconds){
     z.stage="Initial climb";z.offAt=end;g.stage="Initial climb";g.pose=towerClimbPose(z.plan,0);
     event(t.id,"OFF",end);
    }
   }else if(z?.stage==="Initial climb"){
    const elapsed=(end-z.offAt)/1000;
    g.pose=towerClimbPose(z.plan,elapsed);
    if(elapsed>=z.plan.handoffSeconds){
     // Transfer the exact last Tower pose; Departure advances on the next tick.
     z.stage="Handoff";z.handoffAt=end;g.stage="Departure handoff";
     if(departureEnabled){const r=record(t);r.flightPlan??=selectFlightPlan(route(r),t.flightKey,t.modelId,end);g.departure=beginDeparture(g.pose,t.modelId,end,route(r).destination,r.flightPlan,pinnedPerformanceVersion(z.plan));if(g.departure.stage==="Complete")finishDeparture(t,r,g,end);else g.stage="Departure climb";}
    }
   }
  }
 }
 function recoverGround(...args){return measurePerformance("poe-phase-ground-recovery",()=>recoverGroundImpl(...args));}
 function recoverGroundImpl(choices,vehicles,end){
  // Try a verified forward detour only for actual stationary wait cycles.
  // A route change takes effect at this checkpoint, without moving the pose.
  // Bound attempts per aircraft and unchanged geometry; never reverse a taxi.
  let rerouted=false;
  const cycles=groundStepCycles(choices),byId=new Map(choices.map(v=>[v.id,v]));
  for(const cycle of cycles){
   if(rerouted||!cycle.every(id=>vehicles.some(v=>v.id===id&&v.v<=EPS)))continue;
   const signature=recoverySignature(cycle,choices);
   for(const id of cycle){
    const t=tailById(id),r=t&&record(t),g=r?.groundPreview,v=byId.get(id);
    if(!g||!v||g.crossingContact?.controller==="Tower"||g.recoveryAttempt===signature||(g.recoveryReroutes||0)>=2||(g.recoveryAttempts||0)>=8||!["Taxi-in","Taxi-out","Taxi route ready"].includes(g.stage))continue;
    g.recoveryAttempt=signature;g.recoveryAttempts=(g.recoveryAttempts||0)+1;s.groundRecovery.attempts++;
    const next=g.taxiIn?tryArrivalRecoveryRoute(ctx,t,g,v,choices,cycle,barriers):tryGroundRecoveryRoute(ctx,route(r),t,g,v,choices,cycle,barriers,end);
    if(!next)continue;
    endGroundClearance(r,end,"Ground reroute");
    if(next.taxiIn)g.taxiIn=next.taxiIn;else g.taxi=next.taxi;g.motion=next.motion;g.crossingYields=[];g.blocker=null;g.reason=null;
    g.recoveryReroutes=(g.recoveryReroutes||0)+1;g.lastRecovery={kind:"reroute",at:end,members:cycle};
    paths.set(id,{stage:g.stage,path:next.path});s.groundRecovery.reroutes++;rerouted=true;break;
   }
  }
  return rerouted;
 }
 let quietGround=null,ticks=0,activeGroundPasses=0;
 const movementStart=s.cursor;
 while(s.cursor<target){
  ticks++;
  const now=s.cursor,end=now+LIVE_STEP_MS;
  let batches;
  // Only reuse a previously observed inactive preparation. The entire
  // original per-second movement/ATC pipeline below remains authoritative.
  if(canReuseQuietCenterGround(s,target,LIVE_STEP_MS,quietGround)){
   batches=scopes.map(scope=>({scope,owners:[],vehicles:[],active:false}));
   countPerformance("poe-ground-preparation-skipped",scopes.length);
  }else{
   quietGround=null;
   batches=scopes.map(scope=>withScope(scope,()=>({scope,...prepareGround(now)})));
   countPerformance("poe-ground-preparation-passes",scopes.length);
   if(rootCtx.dynamicActivation===true&&rootCtx.quietCenterGround!==false&&batches.every(b=>!b.active&&!b.owners.length)){
    const window=quietCenterGroundWindow(s,target,LIVE_STEP_MS);
    if(window&&window.until>=now+2*LIVE_STEP_MS)quietGround=window;
   }
  }
  for(const b of batches)if(b.active)activeGroundPasses++;
  // Single-airport compatibility: preserve idle fast-forward and old ordering.
  if(scopes.length===1){
   const {owners,vehicles,active}=batches[0];
  if(!active){
   if(hasAirMotion()){const end=now+LIVE_STEP_MS;advance(end);const centerCommands=centerSnapshot(now);advanceDepartures(end);advanceCenters(end,centerCommands);advanceApproaches(end);advanceLandings(end);retireGhostDepartures(s);continue;}
   const next=Math.min(target,s.queue[0]?.at??Infinity,...local().flatMap(t=>{const g=record(t)?.groundPreview;return t.phase==="Taxi-in"&&g?.taxiInRetryAt!=null&&g.taxiInRetryAt>s.cursor?[g.taxiInRetryAt]:[];}),...local().flatMap(t=>{const r=record(t);const wake=departurePlanWakeAt(t,r,(s.parkedStands??s.initialStands)[t.id],now,LIVE_STEP_MS,rootCtx.dynamicActivation===true,r?route(r):null);return wake!=null&&(!rootCtx.dynamicActivation||!r.activationWait)&&!s.groundTows?.[t.id]?[wake]:[];}));
   advance(Math.min(target,Math.max(now+LIVE_STEP_MS,Math.ceil(next/LIVE_STEP_MS)*LIVE_STEP_MS)));continue;
  }
  }
  // All local grants and motion proposals use the same start-of-tick time.
  for(const b of batches)b.choices=withScope(b.scope,()=>moveGround(now,b));
  advance(end);
  for(const b of batches)withScope(b.scope,()=>finishGround(b.choices,end));
  useScope(scopes[0]);
  const centerCommands=centerSnapshot(now);advanceDepartures(end);advanceCenters(end,centerCommands);advanceApproaches(end);advanceLandings(end);
  for(const b of batches)withScope(b.scope,()=>finishTower(b.owners,end));
  retireGhostDepartures(s);
  for(const b of batches)b.rerouted=withScope(b.scope,()=>recoverGround(b.choices,b.vehicles,end));
  useScope(scopes[0]);
  if(scopes.length===1){
   const {owners,choices,rerouted}=batches[0];
  // With every mover stopped and no change, wait for the next new readiness
  // event instead of iterating indefinitely. No hold timer is created.
  if(!activeGroundTows(s).length&&!local().some(t=>departureTugWaiting(record(t)?.groundPreview))&&!rerouted&&!owners.length&&!localOwners().length&&!hasAirMotion()&&choices.every(x=>!x.path||x.movedM<EPS&&x.v<EPS&&!x.complete)){
   const next=Math.min(target,s.queue[0]?.at??Infinity,...local().flatMap(t=>{const g=record(t)?.groundPreview;return t.phase==="Taxi-in"&&g?.taxiInRetryAt!=null&&g.taxiInRetryAt>s.cursor?[g.taxiInRetryAt]:[];}),...local().flatMap(t=>{const r=record(t);const wake=departurePlanWakeAt(t,r,(s.parkedStands??s.initialStands)[t.id],s.cursor,LIVE_STEP_MS,rootCtx.dynamicActivation===true,r?route(r):null);return wake!=null&&(!rootCtx.dynamicActivation||!r.activationWait)&&!s.groundTows?.[t.id]?[wake]:[];}));
   if(next>s.cursor)advance(Math.min(target,Math.ceil(next/LIVE_STEP_MS)*LIVE_STEP_MS));
  }  }
  if(scopes.length>1&&!hasAirMotion()&&batches.every(b=>!b.active&&!b.rerouted)&&scopes.every(q=>withScope(q,()=>!localOwners().length))){
   const next=Math.min(target,s.queue[0]?.at??Infinity,...s.tails.flatMap(t=>{const r=record(t),g=r?.groundPreview;const wake=departurePlanWakeAt(t,r,(s.parkedStands??s.initialStands)[t.id],s.cursor,LIVE_STEP_MS,rootCtx.dynamicActivation===true,r?route(r):null);return t.phase==="Taxi-in"&&g?.taxiInRetryAt>s.cursor?[g.taxiInRetryAt]:wake!=null&&scopeFor(t.airportId)&&(!rootCtx.dynamicActivation||!r.activationWait)&&!s.groundTows?.[t.id]?[wake]:[];}));
   if(next>s.cursor)advance(Math.min(target,Math.ceil(next/LIVE_STEP_MS)*LIVE_STEP_MS));
  }
 }

 for(const q of scopes)updateTowService(s,q.origin.id,s.cursor);
 countPerformance("poe-movement-ticks",ticks);
 countPerformance("poe-movement-simulated-seconds",(s.cursor-movementStart)/LIVE_STEP_MS);
 countPerformance("poe-ground-active-passes",activeGroundPasses);
 return measurePerformance("poe-history-archive-join",()=>archive.restore(s));
}
const EPS=1e-6;
