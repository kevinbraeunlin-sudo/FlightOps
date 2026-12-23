// Conservative provisional game arrival-window guard. No real ATC minima.
import {distance} from "./runwayPlanning.js";
import {casToTas,performanceProfile,pinnedPerformanceVersion} from "./flightPerformance.js";
import {physicalRunway} from "./runwayIdentity.js";
import {liveShapesConflict} from "./liveAircraftGround.js";
import {approachActive,finalCoordinates,stepMissedApproach,stepApproach} from "./progressiveApproach.js";
import {wakeCategory,wakeSeconds,towerClimbPose} from "./progressiveTower.js";
import {LANDING_DECISION_AGL_FT,LANDING_DECISION_ALONG_NM} from "./finalDecision.js";
export const ARRIVAL_WINDOW_BUFFER_S=30,ARRIVAL_WINDOW_BOUNDARY_NM=3;
// Game-only minimum distance for a NEW start; actual time to clear may
// require substantially more distance. A new line-up keeps its own gate.
export const LINE_UP_FINAL_GATE_NM=5,TAKEOFF_FINAL_GATE_NM=3.5;
const UNKNOWN_ARRIVAL_BOUNDARY_NM=10;

// A bounded read-only projection of the simulator's actual terminal legs,
// not a radial ETA or a clearance. Known pre-final patterns only. Retain
// a full 60s uncertainty margin before the predicted Tower handoff.
export const PATTERN_WINDOW_RECHECK_MS=15000,PATTERN_WINDOW_MARGIN_MS=60000;
const preFinalPattern=a=>!!a&&!a.runwayUnavailable&&["Entry","Downwind","Base"].includes(a.stage)&&a.points&&a.runway?.ident;
export function predictPatternWindow(a,pose,now){
 if(!preFinalPattern(a)||a.lastAt!==now||!pose?.airborne)return null;
 try{
  let next={approach:a,pose};
  for(let i=1;i<=900;i++){
   next=stepApproach(next.approach,next.pose,now+i*1000);
   if(next.approach.stage==="Complete"){
    const handoffAt=now+i*1000;
    return {checkedAt:now,stage:a.stage,runway:a.runway.ident,selectedAt:a.runwaySelectedAt,legStartedAt:a.legStartedAt,handoffAt,deadline:handoffAt-PATTERN_WINDOW_MARGIN_MS};
   }
   if(!approachActive(next.approach)||["Hold","Go-around"].includes(next.approach.stage))break;
  }
 }catch{}
 return null;
}
export function patternWindowCurrent(g,now){
 const a=g?.approach,f=g?.trafficWindowForecast;
 return !g?.landing&&preFinalPattern(a)&&f&&f.stage===a.stage&&f.runway===a.runway.ident&&f.selectedAt===a.runwaySelectedAt&&f.legStartedAt===a.legStartedAt&&Number.isFinite(f.checkedAt)&&now>=f.checkedAt&&now-f.checkedAt<=PATTERN_WINDOW_RECHECK_MS&&Number.isFinite(f.deadline)&&f.deadline===f.handoffAt-PATTERN_WINDOW_MARGIN_MS?f:null;
}
export function refreshPatternWindows(state,airport,now){
 for(const t of state.tails){
  if(t.phase!=="Airborne")continue;
  const r=state.records[t.flightKey],g=r?.groundPreview;
  if(r?.destinationId!==airport.id||g?.landing||!preFinalPattern(g?.approach))continue;
  if(patternWindowCurrent(g,now)&&now-g.trafficWindowForecast.checkedAt<PATTERN_WINDOW_RECHECK_MS)continue;
  const a=g.approach,f=g.trafficWindowForecast;
  if(f&&f.stage===a.stage&&f.runway===a.runway.ident&&f.selectedAt===a.runwaySelectedAt&&f.legStartedAt===a.legStartedAt&&now-f.checkedAt<PATTERN_WINDOW_RECHECK_MS)continue;
  g.trafficWindowForecast=predictPatternWindow(a,g.pose,now)??{checkedAt:now,stage:a.stage,runway:a.runway.ident,selectedAt:a.runwaySelectedAt,legStartedAt:a.legStartedAt,deadline:null};
 }
}

const headingError=(a,b)=>Math.abs((a-b+540)%360-180);
// Conservative time-to-final-boundary proxy for the actual synthetic legs.
// A direct radial distance incorrectly treats an aircraft flying AWAY on
// downwind as already entering final. Deduct a generous allowance for
// fly-by turns; holds use the shortest direct rejoin rather than a full orbit.
export function arrivalBoundaryDistance(approach,pose,boundary=ARRIVAL_WINDOW_BOUNDARY_NM){
 const rw=approach?.runway;
 if(!rw?.threshold)return null;
 const radial=Math.max(0,distance(pose,rw.threshold)-boundary);
 const pts=approach.points;
 if(approach.stage==="Final"){
  // Older checkpoint fixtures can lack the runway heading. Preserve the
  // radial fallback rather than propagating NaN into the arrival window.
  if(!Number.isFinite(rw.heading))return Math.max(0,distance(pose,rw.threshold)-UNKNOWN_ARRIVAL_BOUNDARY_NM);
  const c=finalCoordinates(rw,pose);
  return Number.isFinite(c.alongNm)?Math.max(0,c.alongNm-boundary):radial;
 }
 if(!pts||!["Entry","Downwind","Base"].includes(approach.stage))return radial;
 const points=approach.stage==="Entry"?[pts.start,pts.base,pts.intercept]:approach.stage==="Downwind"?[pts.base,pts.intercept]:[pts.intercept];
 if(points.some(p=>!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lng)))return radial;
 const routed=points.reduce((sum,p,i)=>sum+distance(i?points[i-1]:pose,p),0)+Math.max(0,distance(pts.intercept,rw.threshold)-boundary);
 // At most a 5NM lead per transition, and a radial lower bound.
 return Math.max(radial,routed-5*points.length);
}
// Established, same-direction final: estimate the earliest arrival at the
// game decision gate using actual and modeled final speeds. Unknown or
// conflicting runway/heading retains the earlier conservative boundary.
export function finalSlotDeadline(runway,pose,now,vappIasKt=null,approachFinal=false,phase="takeoff"){
 if(!runway?.threshold||![runway.heading,pose?.lat,pose?.lng,pose?.heading,pose?.groundSpeedKt].every(Number.isFinite))return null;
 const c=finalCoordinates(runway,pose);
 if(!Number.isFinite(c.alongNm)||Math.abs(c.crossNm)>.35||headingError(pose.heading,runway.heading)>15)return null;
 const tas=Number.isFinite(vappIasKt)&&Number.isFinite(pose.altitudeFt)?casToTas(Math.min(180,vappIasKt+20),pose.altitudeFt):220;
 const speed=Math.max(pose.groundSpeedKt,Number.isFinite(tas)?tas:220,180);
 const bound=approachFinal&&Number.isFinite(vappIasKt)&&Number.isFinite(pose.altitudeFt)?Math.max(speed,casToTas(180,pose.altitudeFt)):speed;
 // Minimum entry gate is checked at the instant a NEW clearance is
 // requested. It is not a second distance that must still remain after
 // the departure has physically cleared. Time budget includes actual
 // line-up (when applicable), roll, protected initial climb and wake.
 const gate=phase==="lineup"?LINE_UP_FINAL_GATE_NM:TAKEOFF_FINAL_GATE_NM;
 if(phase!=="committed"&&c.alongNm<=gate+1e-6)return now;
 const thresholdAt=now+Math.max(0,c.alongNm)/bound*3600000;
 return Math.max(now,thresholdAt-ARRIVAL_WINDOW_BUFFER_S*1000);
}
// A landing already on the pavement can use the time until the next
// final's actual decision height. This is NOT a new takeoff slot.
export function rolloutFinalDeadline(runway,pose,now,vappIasKt=null,fieldFt=null,approachFinal=false){
 if(finalSlotDeadline(runway,pose,now,vappIasKt,approachFinal)==null)return null;
 const c=finalCoordinates(runway,pose);
 const agl=Number.isFinite(fieldFt)&&Number.isFinite(pose.altitudeFt)?pose.altitudeFt-fieldFt:pose.aglFt;
 if(Number.isFinite(agl)&&agl<=LANDING_DECISION_AGL_FT)return now;
 const tas=Number.isFinite(vappIasKt)&&Number.isFinite(pose.altitudeFt)?casToTas(Math.min(180,vappIasKt+20),pose.altitudeFt):220;
 const speed=Math.max(pose.groundSpeedKt,Number.isFinite(tas)?tas:220,180);
 const bound=approachFinal&&Number.isFinite(vappIasKt)&&Number.isFinite(pose.altitudeFt)?Math.max(speed,casToTas(180,pose.altitudeFt)):speed;
 return now+Math.max(0,c.alongNm-LANDING_DECISION_ALONG_NM)/bound*3600000;
}
export function fitsArrivalSlot(clearAt,deadline){
 return Number.isFinite(clearAt)&&Number.isFinite(deadline)&&clearAt<deadline;
}
// Predict concurrent low-altitude motion before granting a different
// runway's departure. The same runway is held independently of this probe.
// Only the fixed modeled missed segment is forecast; rejoin turns remain
// subject to the live airborne controllers. Game-only thresholds.
export function parallelMissedConflict(runway,fieldFt,modelId,pose,plan,now,clearAt){
 if(!modelId||!runway?.opposite||!plan?.rotation||!plan.perf||!Number.isFinite(plan.handoffSeconds)||![fieldFt,pose?.altitudeFt,pose?.heading,pose?.groundSpeedKt,clearAt].every(Number.isFinite))return false;
 const offAt=clearAt-plan.handoffSeconds*1000;
 if(offAt<now||offAt-now>180000)return false;
 let p=pose,done=false;
 for(let at=now;at<=clearAt;){
  if(at>=offAt){
   const dep=towerClimbPose(plan,(at-offAt)/1000);
   if(distance(dep,p)<3&&Math.abs(dep.altitudeFt-p.altitudeFt)<1000)return true;
  }
  if(done||at===clearAt)break;
  const nextAt=Math.min(clearAt,at+5000,at<offAt?offAt:Infinity);
  const step=stepMissedApproach(runway,fieldFt,modelId,p,(nextAt-at)/1000);
  p=step.pose;done=step.complete;at=nextAt;
 }
 return false;
}
export function arrivalWindow(state,airport,plan,departureId,now,clearAt,barriers=[],phase="takeoff"){
 let earliest=null,otherId=null,source=null,arrivalRunway=null;
 const finalSlots=[],deferredArrivals=[];
 for(const t of state.tails){
  if(t.id===departureId||t.phase!=="Airborne")continue;
  const r=state.records[t.flightKey],g=r?.groundPreview;if(r?.destinationId!==airport.id)continue;
  const a=g?.approach,l=g?.landing;
  if(l&&!["Final","Go-around","Missed approach pending"].includes(l.stage))continue;
  // An unresolved airborne arrival is not proof of a free arrival window.
  if(a&&!approachActive(a)&&!l&&!["Unresolved","Unavailable","Complete"].includes(a.stage))continue;
  const intent=g?.arrivalIntent;
  const assigned=intent&&now-intent.checkedAt<=30000&&g.center?.stage!=="Complete"?intent.runway:null;
  const rw=l?.plan??a?.runway??assigned;
  const missed=l?.stage==="Go-around"||l?.stage==="Missed approach pending"||!l&&a?.stage==="Go-around";
  if(missed&&rw&&phase!=="rollout"){
   const foreign=barriers.filter(b=>b.key===physicalRunway(rw.ident)).map(b=>b.shape);
   const sameOrIntersecting=physicalRunway(rw.ident)===plan.key||!!(foreign.length&&plan.shapes?.length&&liveShapesConflict(plan.shapes,foreign));
   if(sameOrIntersecting||parallelMissedConflict(rw,l?.plan.fieldFt??a?.fieldFt,t.modelId,g?.pose,plan,now,clearAt)){
    earliest=now;otherId=t.id;source="Missed approach corridor";arrivalRunway=rw.ident;break;
   }
   if(foreign.length&&plan.shapes?.length){deferredArrivals.push({id:t.id,stage:"Go-around",runway:rw.ident});continue;}
  }
  if(rw&&physicalRunway(rw.ident)!==plan.key){
   const foreign=barriers.filter(b=>b.key===physicalRunway(rw.ident)).map(b=>b.shape);
   if(foreign.length&&plan.shapes?.length&&!liveShapesConflict(plan.shapes,foreign))continue;
  }
  const p=g?.pose;if(!p||![p.lat,p.lng,p.groundSpeedKt].every(Number.isFinite)){earliest=now;otherId=t.id;source="Missing airborne pose";arrivalRunway=rw?.ident??null;break;}
  const sameDirection=rw?.ident===plan.ident&&physicalRunway(rw.ident)===plan.key;
  // Known pre-final traffic is sequenced by Approach. It does not own
  // the runway. Unknown, unavailable, opposite or intersecting traffic
  // still uses the conservative fallback. Rollout pressure sees all.
  const preFinal=!l&&sameDirection&&(a?["Entry","Downwind","Base","Hold"].includes(a.stage)&&!a.runwayUnavailable&&(a.stage!=="Hold"||Number.isFinite(a.holdTurnDeg)):!!assigned&&g.center?.stage==="Descent");
  if(phase!=="rollout"&&preFinal){deferredArrivals.push({id:t.id,stage:a?.stage??"Center descent",runway:rw.ident});continue;}
  const knownPattern=sameDirection&&a&&approachActive(a)&&a.stage!=="Final";
  // Known Approach finals have a nominal 180 IAS bound, not an
  // unidentified fallback. Retain all departure guard distances.
  const finalVapp=l?.plan?.vappIasKt??(!l&&a?.stage==="Final"?performanceProfile(t.modelId,pinnedPerformanceVersion(a))?.approachIAS:null);
  const finalDeadline=sameDirection&&(l?.stage==="Final"||!l&&a?.stage==="Final")?(phase==="rollout"?rolloutFinalDeadline(rw,p,now,finalVapp,l?.plan?.fieldFt??a?.fieldFt,!l):finalSlotDeadline(rw,p,now,finalVapp,!l,phase)):null;
  const boundary=knownPattern?ARRIVAL_WINDOW_BOUNDARY_NM:UNKNOWN_ARRIVAL_BOUNDARY_NM;
  const routed=!l&&a?arrivalBoundaryDistance(a,p,boundary):null;
  const nm=routed??Math.max(0,distance(p,rw?.threshold??airport)-boundary);
  // A modeled orbit cannot complete sooner than the remaining angle / 3deg/s.
  const orbitMs=knownPattern&&a.stage==="Hold"&&Number.isFinite(a.holdTurnDeg)?Math.max(0,360-a.holdTurnDeg)/3*1000:0;
  const gs=Math.max(300,p.groundSpeedKt);
  const gateMs=Math.max(nm/gs*3600000,orbitMs);
  // Unassigned or misaligned traffic retains the old 10NM guard plus
  // its time buffer. Known synthetic legs use the 3NM gate and 30s
  // threshold reserve, not another 30s on top of that gate.
  const pattern=phase!=="rollout"&&!sameDirection&&plan.ident&&physicalRunway(rw?.ident)===plan.key?patternWindowCurrent(g,now):null;
  let eta=pattern?Math.max(now,pattern.deadline):finalDeadline??Math.max(now,now+gateMs-(knownPattern?Math.max(0,ARRIVAL_WINDOW_BUFFER_S*1000-boundary/gs*3600000):ARRIVAL_WINDOW_BUFFER_S*1000));
  // Same-direction final requests use a dynamic time budget plus the
  // minimum entry gates in finalSlotDeadline; opposite/unknown/missed
  // traffic retains its more conservative policy.
  if(l?.stage==="Final"&&fitsArrivalSlot(clearAt,eta)&&finalDeadline!=null)finalSlots.push(t.id);
  if(earliest===null||eta<earliest){earliest=eta;otherId=t.id;source=pattern?"Approach pattern forecast":l?"Tower landing":a?"Approach "+a.stage:assigned?"Center assigned runway":"Unassigned inbound";arrivalRunway=rw?.ident??null;}
 }
 const allowed=earliest===null||fitsArrivalSlot(clearAt,earliest);
 return {allowed,earliest,otherId,clearAt,source,arrivalRunway,finalSlots:allowed?finalSlots:[],deferredArrivals,bufferSeconds:ARRIVAL_WINDOW_BUFFER_S,decisionGateNm:phase==="rollout"?LANDING_DECISION_ALONG_NM:TAKEOFF_FINAL_GATE_NM,lineUpGateNm:LINE_UP_FINAL_GATE_NM,takeoffGateNm:TAKEOFF_FINAL_GATE_NM,slackSeconds:earliest===null?null:(earliest-clearAt)/1000};
}
export function arrivalWakeUntil(state,airportId,plan,modelId,records=Object.values(state.records)){
 let at=0;
 for(const r of records){
  const l=r.groundPreview?.landing;
  if(l?.plan.airportId!==airportId||l.plan.key!==plan.key||r.actual.ON==null)continue;
  at=Math.max(at,r.actual.ON+1000*wakeSeconds(wakeCategory(l.modelId),wakeCategory(modelId)));
 }
 return at;
}
