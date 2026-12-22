// Read-only gate release prediction. Never writes lifecycle, occupancy,
// movement or clearance. A forecast is conditional, not a physical release.
import {prepareProgressiveGround,completeProgressivePushback} from "./progressiveGround.js";
import {selectFlightPlan} from "./flightPlanVariants.js";
import {liveGroundPath,livePose,liveShape,liveShapesConflict,liveStoppingShapes,liveRunwayLimit,liveSweep,stepLiveGround} from "./liveAircraftGround.js";
import {distance} from "./runwayPlanning.js";
import {TUG_SERVICE_WINDOW_MS} from "./towTugPose.js";
export const STAND_RELEASE_WINDOW_MS=20*60000,STAND_RELEASE_MARGIN_MS=2*60000,STAND_RELEASE_RECHECK_MS=30000;
const turn=(a,b)=>Math.abs((a-b+540)%360-180);
const samePose=(a,b)=>!!a&&!!b&&distance(a,b)*1852<=.1&&turn(a.heading,b.heading)<=5;
export function standReleaseWindow(releaseAt,at,eta){
 return [releaseAt,at,eta].every(Number.isFinite)&&releaseAt>=at&&releaseAt<=at+STAND_RELEASE_WINDOW_MS&&releaseAt+STAND_RELEASE_MARGIN_MS<=eta;
}
// Conservative direct-distance ETA, additionally bounded by schedule if
// available. No assumption of a particular approach or taxi duration.
export function standReleaseArrivalETA(record,at,airport){
 const g=record.groundPreview,p=g?.pose,c=g?.center,a=g?.approach;
 if(!p||!Number.isFinite(p.groundSpeedKt)||p.groundSpeedKt<=0)return null;
 const nm=a?.runway?.threshold?distance(p,a.runway.threshold):c?.stage!=="Complete"&&Number.isFinite(c?.remainingNm)?c.remainingNm:distance(p,airport);
 const estimate=Number.isFinite(nm)?at+Math.max(0,nm)/Math.max(p.groundSpeedKt,a?220:350)*3600000:Infinity;
 const schedule=Number.isFinite(record.estimatedArrival)?record.estimatedArrival:Infinity;
 const eta=Math.min(estimate,schedule);
 return Number.isFinite(eta)?eta:null;
}
// Simulate the already verified initial stand-clearing segment on the
// existing AFC. Other aircraft are treated as stationary protected
// envelopes; we never forecast that an obstruction will move.
export function forecastStandRelease(ctx,state,claim,inbound,stand,at,eta,barriers,vehicles=[],diagnose=null){
 const reject=(reason,detail={})=>{if(typeof diagnose==="function")diagnose({reason,...detail});return null;};
 const origin=ctx.profile.homebase,t=state.tails.find(x=>x.id===claim.aircraftId),r=state.records[t?.flightKey],parked=(state.parkedStands??state.initialStands??{})[t?.id];
 if(!t||!r||!parked||parked.id!==stand.id||claim.stand.id!==stand.id||t.airportId!==origin.id||r.originId!==origin.id||r.aircraftId!==t.id||r.actual?.OUT!=null||r.status==="blocked"||r.flightPlan?.status==="Blocked"||r.activationWait||state.groundTows?.[t.id]||r.groundPreview?.stage==="Blocked"||r.groundPreview?.blocker!=null||r.groundPreview?.reason)return reject("Owner or departure not eligible");
 if(!["Parked","Ground handling","Boarding","Final checks","Ready for departure"].includes(t.phase)||!Number.isFinite(r.scheduled))return reject("Owner phase or schedule unavailable",{phase:t.phase});
 const ready=t.phase==="Ready for departure"?t.readyAt??r.readyAt:t.tasks?.length&&t.tasks.every(x=>Number.isFinite(x.end)&&["pending","active","complete"].includes(x.status))?Math.max(...t.tasks.map(x=>x.end)):null;
 if(!Number.isFinite(ready)||Math.max(at,ready,r.scheduled)>at+STAND_RELEASE_WINDOW_MS)return reject("Readiness outside release window",{ready,scheduled:r.scheduled,at});
 const route=ctx.profile.routes?.find(x=>x.id===r.routeId);
 if(!route||route.enabled===false||route.origin?.id!==origin.id||route.destination?.id!==r.destinationId||ctx.dynamicActivation&&!ctx.groundByAirport?.[r.destinationId])return reject("Departure route unavailable");
 const startAt=Math.max(at,ready,r.scheduled);
 try{
  if(selectFlightPlan(route,t.flightKey,t.modelId,startAt).status==="Blocked")return reject("Flight plan blocked");
  const g=prepareProgressiveGround(ctx,route,t.modelId,parked,startAt);
  if(!["Pushback","Taxi route ready"].includes(g.stage))return reject("Departure procedure blocked",{stage:g.stage,detail:g.reason});
  const reverse=g.stage==="Pushback",path=liveGroundPath(reverse?g.reverse:g.taxi.points,t.modelId,reverse?g.speedKt:g.taxi.speedKt,reverse,false,ctx.profile.fleet?.find(x=>x.id===t.id)?.maxTaxiSpeedKt??null);
  const limit=liveRunwayLimit(path,barriers,origin,reverse?null:g.taxi.runwayEnd);
  if(limit.distance<.1||reverse&&limit.kind!=="pushback complete"||!reverse&&!["holding point","runway crossing required"].includes(limit.kind))return reject("Initial movement not verified",{limit});
  const start=livePose(path,0),end=livePose(path,limit.distance);
  if(!samePose(start,{...parked.position,heading:parked.heading}))return reject("Initial pose mismatch",{start,parked:parked.position});
  // Require a verified onward departure at the pushback endpoint too.
  const onward=reverse?completeProgressivePushback(ctx,route,t.modelId,g,startAt,end):null;
  if(reverse&&onward.stage!=="Taxi route ready")return reject("Onward departure not verified",{stage:onward.stage,detail:onward.reason});
  const current=vehicles.find(v=>v.id===t.id);
  if(current&&(!samePose(current.pose,start)||current.path&&current.s>1e-6||current.pose.groundSpeedKt>.01))return reject("Actual owner pose or motion mismatch",{pose:current.pose,start});
  const others=vehicles.filter(v=>v.id!==t.id).flatMap(v=>liveStoppingShapes(v,origin));
  // Include all actual parked neighbours even if the caller omitted a marker.
  for(const other of state.tails){const p=(state.parkedStands??state.initialStands??{})[other.id];if(other.id!==t.id&&other.airportId===origin.id&&p?.position)others.push(liveShape({...p.position,heading:p.heading},other.modelId,origin));}
  if(liveShapesConflict(liveSweep(path,0,limit.distance,origin,true),others))return reject("Protected departure sweep obstructed");
  const incoming=liveShape({...stand.position,heading:stand.heading},inbound.modelId,origin);
  const segments=[{path,limit,start,end}];
  // Some compact native pushbacks finish with the owner's footprint still
  // touching the prospective arrival stand. Forecast the existing verified
  // onward taxi only as far as the first protected hold, not a future runway
  // grant or a path invented to free the gate. Require actual pose continuity,
  // full protected sweeps and a clear terminal footprint. Use a conservative
  // time for that whole segment instead of guessing the first clear instant.
  if(liveShapesConflict([incoming],[liveShape(end,t.modelId,origin)])){
   if(!reverse||!onward?.taxi?.points?.length)return reject("Initial endpoint still overlaps inbound stand",{distanceM:limit.distance,end});
   const nextPath=liveGroundPath(onward.taxi.points,t.modelId,onward.taxi.speedKt,false,false,ctx.profile.fleet?.find(x=>x.id===t.id)?.maxTaxiSpeedKt??null);
   const nextLimit=liveRunwayLimit(nextPath,barriers,origin,onward.taxi.runwayEnd),nextStart=livePose(nextPath,0),nextEnd=livePose(nextPath,nextLimit.distance);
   if(!samePose(end,nextStart)||nextLimit.distance<.1||!["holding point","runway crossing required"].includes(nextLimit.kind))return reject("Stand-clearing onward taxi not verified",{limit:nextLimit});
   if(liveShapesConflict(liveSweep(nextPath,0,nextLimit.distance,origin,true),others))return reject("Protected onward taxi sweep obstructed");
   if(liveShapesConflict([incoming],[liveShape(nextEnd,t.modelId,origin)]))return reject("Onward hold still overlaps inbound stand");
   segments.push({path:nextPath,limit:nextLimit,start:nextStart,end:nextEnd});
  }
  let seconds=0;
  const serviceMs=reverse?2*TUG_SERVICE_WINDOW_MS:0;
  for(const segment of segments){
   let v={id:t.id,modelId:t.modelId,path:segment.path,s:0,v:0,end:segment.limit.distance,pose:segment.start};
   while(!v.complete&&seconds<600){
    v=stepLiveGround([v],origin)[0];seconds++;
    if(!v.complete&&v.movedM<1e-6&&v.v<1e-6)return reject("Forecast motion stalled",{seconds});
   }
   if(!v.complete)return reject("Forecast movement time limit",{seconds});
  }
  // Small additional forecast buffer for clearance and service variability.
  const releaseAt=startAt+serviceMs+seconds*1000+60000,releaseStage=segments.length>1?"Onward taxi to first hold":reverse?"Pushback complete":"Taxi to first hold";
  return standReleaseWindow(releaseAt,at,eta)?{version:1,airportId:origin.id,standId:stand.id,aircraftId:t.id,flightKey:t.flightKey,checkedAt:at,estimatedReleaseAt:releaseAt,arrivalETA:eta,departureRunway:g.runwayEnd??g.taxi?.runwayEnd,sourceFetchedAt:ctx.data.fetchedAt??null,releaseStage,motionSeconds:seconds}:reject("Predicted release outside window",{releaseAt,at,eta,startAt,seconds,serviceMs,releaseStage});
 }catch(e){return reject("Forecast validation exception",{message:String(e?.message??e)});}
 return reject("Forecast movement time limit");
}
