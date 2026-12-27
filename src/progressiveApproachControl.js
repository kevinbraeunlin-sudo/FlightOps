import {mergeArchivedHandoffs} from "./flightHistoryArchive.js";
// POE-06 Approach II: per-airport physical-runway sequencing, game-only parameters.
import {distance,offset} from "./runwayPlanning.js";
import {performanceProfile,pinnedPerformanceVersion,casToTas,tasToCas} from "./flightPerformance.js";
import {finalSpeedTarget,selectFinalSpeedInstruction,FINAL_SPEED_RELEASE_NM,FINAL_SPEED_RATE_KT_S} from "./finalSpeed.js";
import {physicalRunway} from "./runwayIdentity.js";
import {wakeCategory,wakeSeconds,finalWakeGapNm} from "./wakeSeparation.js";
export {finalWakeGapNm} from "./wakeSeparation.js";
import {approachActive,finalCoordinates,APPROACH_TOWER_NM,MAX_DOWNWIND_EXTENSION_NM} from "./progressiveApproach.js";
import {LANDING_DECISION_AGL_FT,LANDING_DECISION_ALONG_NM,FINAL_GLIDE_FT_PER_NM,MODELED_TOUCHDOWN_M} from "./finalDecision.js";
export const APPROACH_GAP_NM=3,APPROACH_VERTICAL_FT=1000,APPROACH_HOLD_GATE_NM=10;
// Actual runway-aligned inbound traffic includes Tower finals after handoff.
// Only a leader can delay an established follower; an injection must also
// preserve the gap for a pre-existing aircraft behind the proposed entry.
export function finalTrafficGap(state,airportId,runway,pose,modelId,excludeId=null,injection=false){
 const key=physicalRunway(runway?.ident),own=finalCoordinates(runway,pose);
 for(const t of state.tails){
  if(t.id===excludeId)continue;
  const r=state.records[t.flightKey],g=r?.groundPreview,l=g?.landing,a=g?.approach,p=g?.pose;
  if(!p?.airborne||r.destinationId!==airportId)continue;
  const rw=l?.stage==="Final"||l?.stage==="Go-around"?l.plan:approachActive(a)?a.runway:null;
  if(!rw||physicalRunway(rw.ident)!==key)continue;
  if(rw.ident!==runway.ident)return {id:t.id,reason:"Opposite-direction arrival"};
  if(l?.stage!=="Final"&&a?.stage!=="Final"&&l?.stage!=="Go-around"&&a?.stage!=="Go-around")continue;
  const other=finalCoordinates(runway,p);
  if(!Number.isFinite(other.alongNm)||Math.abs(other.crossNm)>.5)continue;
  const ahead=other.alongNm<=own.alongNm;
  if(!ahead&&!injection)continue;
  const gap=Math.abs(own.alongNm-other.alongNm),required=ahead?finalWakeGapNm(t.modelId,modelId):finalWakeGapNm(modelId,t.modelId);
  // Only project closing speed until the leading aircraft reaches threshold.
  const leader=ahead?p:pose,follower=ahead?pose:p,leadNm=ahead?other.alongNm:own.alongNm;
  const seconds=Math.min(60,Math.max(0,leadNm)*3600/Math.max(120,leader.groundSpeedKt||0));
  const closure=Math.max(0,(follower.groundSpeedKt||0)-(leader.groundSpeedKt||0))*seconds/3600;
  if(gap+1e-4<required+closure)return {id:t.id,gapNm:gap,requiredNm:required,reason:"Final wake spacing"};
 }
 return null;
}
// A current, aligned Tower final is covered by live final spacing.
// Do not additionally impose the historical transfer-of-control timer.
function trackedFinalHandoff(record,h){
 const g=record.groundPreview,l=g?.landing,p=g?.pose,rw=l?.plan;
 if(!h||l?.stage!=="Final"||!p?.airborne||!rw?.threshold||l.grantedAt!==h.at||l.modelId!==h.modelId||rw.airportId!==h.destinationId||rw.ident!==h.runway?.ident)return false;
 if(![rw.heading,p.heading,p.groundSpeedKt,p.altitudeFt,p.lat,p.lng].every(Number.isFinite))return false;
 const q=finalCoordinates(rw,p);
 return Number.isFinite(q.alongNm)&&q.alongNm>=0&&Math.abs(q.crossNm)<=.35&&Math.abs((p.heading-rw.heading+540)%360-180)<=15;
}
export function untrackedHandoffHistory(state,archive=null){
 const active=new Set((state.tails??[]).map(t=>t.flightKey));
 const entries=Object.entries(state.records).flatMap(([key,r])=>{
  const h=r.groundPreview?.landingHandoff??r.groundPreview?.lastMissedHandoff;
  return h&&(!active.has(key)||!trackedFinalHandoff(r,h))?[[key,h]]:[];
 });
 return mergeArchivedHandoffs(entries,archive);
}
export function ghostHandoffWait(state,airportId,runway,pose,modelId,at){
 const eta=at+Math.max(0,finalCoordinates(runway,pose).alongNm-APPROACH_TOWER_NM)*3600000/Math.max(150,pose.groundSpeedKt);
 for(const h of untrackedHandoffHistory(state)){
  if(h.destinationId===airportId&&physicalRunway(h.runway?.ident)===physicalRunway(runway.ident)&&eta<h.at+1000*wakeSeconds(wakeCategory(h.modelId),wakeCategory(modelId)))return true;
 }
 return false;
}
export const approachRunwayKey=a=>a?.destinationId==null||!physicalRunway(a?.runway?.ident)?null:String(a.destinationId)+":"+physicalRunway(a.runway.ident);
function remaining(a,p){
 if(a.stage==="Final")return Math.max(0,finalCoordinates(a.runway,p).alongNm-8);
 if(a.stage==="Hold")return 20; // deterministic estimate, not a touchdown ETA
 if(a.stage==="Base")return distance(p,a.points.intercept)+Math.max(0,finalCoordinates(a.runway,a.points.intercept).alongNm-APPROACH_TOWER_NM);
 if(a.stage==="Downwind")return distance(p,a.points.base)+distance(a.points.base,a.points.intercept)+Math.max(0,finalCoordinates(a.runway,a.points.intercept).alongNm-APPROACH_TOWER_NM);
 return distance(p,a.points.start)+distance(a.points.start,a.points.base)+distance(a.points.base,a.points.intercept)+Math.max(0,finalCoordinates(a.runway,a.points.intercept).alongNm-APPROACH_TOWER_NM);
}
const priority=x=>x.approach.stage==="Final"?0:x.approach.stage==="Base"?1:x.approach.stage==="Downwind"?2:x.approach.stage==="Hold"?3:4;
// A bounded straight-track forecast is a game sequencing trigger, not a
// guarantee of separation through turns. Avoid waiting until the 2 NM merge.
export function predictApproachProximity(a,b){
 if(![a.pose,b.pose].every(p=>Number.isFinite(p.heading)&&Number.isFinite(p.groundSpeedKt)&&Number.isFinite(p.altitudeFt)))return false;
 const vertical=Math.abs(a.pose.altitudeFt-b.pose.altitudeFt);
 if(vertical>=APPROACH_VERTICAL_FT)return false;
 for(let t=0;t<=75;t+=5){
  const pa=offset(a.pose,a.pose.heading,a.pose.groundSpeedKt*t/3600),pb=offset(b.pose,b.pose.heading,b.pose.groundSpeedKt*t/3600);
  if(distance(pa,pb)<APPROACH_GAP_NM+.5)return true;
 }
 return false;
}
// Convert directional arrival distance to a provisional merge-time budget.
// Use the slower of current leader GS and its nominal final TAS; never use
// departure wake seconds for the predicted arrival pair.
export function arrivalMergeBudget(leader,follower){
 const requiredNm=finalWakeGapNm(leader.modelId,follower.modelId);
 const perf=performanceProfile(leader.modelId,pinnedPerformanceVersion(leader.approach));
 const nominal=perf?casToTas(perf.approachIAS,leader.pose.altitudeFt):leader.pose.groundSpeedKt;
 const speed=Math.max(60,Math.min(leader.pose.groundSpeedKt,nominal));
 return {requiredNm,requiredSeconds:requiredNm*3600/speed};
}
// Stable one-pass equivalent of filtering and sorting history per aircraft.
// Retain the first entry on equal timestamps, matching stable sort order.
// Expired handoffs are deliberately retained for exact slotAt diagnostics.
export function latestHandoffsByRunway(history,at,keys){
 const latest=new Map();
 for(const h of history){
  const key=approachRunwayKey(h);
  if(!keys.has(key)||!(h.at<=at))continue;
  const prior=latest.get(key);
  if(!prior||h.at-prior.at>0)latest.set(key,h);
 }
 return latest;
}
export function coordinateApproaches(traffic,history,owners,at){
 const groups=new Map(),results=[];
 for(const a of traffic){
  if(!approachActive(a.approach)||a.approach.stage==="Go-around")continue;
  const key=approachRunwayKey(a.approach);if(!key)continue;
  const row={...a,key,remainingNm:remaining(a.approach,a.pose)};
  row.etaSeconds=row.remainingNm/Math.max(150,a.pose.groundSpeedKt)*3600;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
 }
 const latest=latestHandoffsByRunway(history,at,groups);
 for(const [key,rows] of groups){
  const last=latest.get(key);
  rows.sort((a,b)=>priority(a)-priority(b)||(a.approach.stage==="Final"&&b.approach.stage==="Final"&&a.approach.runway.ident===b.approach.runway.ident?finalCoordinates(a.approach.runway,a.pose).alongNm-finalCoordinates(b.approach.runway,b.pose).alongNm:0)||a.etaSeconds-b.etaSeconds||a.approach.startedAt-b.approach.startedAt||a.id-b.id);
  for(let i=0;i<rows.length;i++){
   const a=rows[i],leader=rows[i-1],stage=a.approach.stage,coords=finalCoordinates(a.approach.runway,a.pose);
   const slotAt=last?last.at+1000*wakeSeconds(wakeCategory(last.modelId),wakeCategory(a.modelId)):null;
   const runwayBusy=owners.some(o=>o.key===key&&o.id!==a.id);
   const wakeWait=slotAt!=null&&at<slotAt;
   const gap=leader?distance(a.pose,leader.pose):null;
   const verticalGap=leader?Math.abs(a.pose.altitudeFt-leader.pose.altitudeFt):null;
   const sameFinal=leader?.approach.stage==="Final"&&stage==="Final"&&leader.approach.runway.ident===a.approach.runway.ident;
   const requiredNm=leader&&sameFinal?finalWakeGapNm(leader.modelId,a.modelId):APPROACH_GAP_NM;
   const currentLoss=leader!=null&&gap<requiredNm&&(sameFinal||verticalGap<APPROACH_VERTICAL_FT);
   const gapSeconds=leader?a.etaSeconds-leader.etaSeconds:null;
   const merge=leader?arrivalMergeBudget(leader,a):null;
   const requiredSeconds=merge?.requiredSeconds??null;
   // Detect closure before the Base-to-Final merge, not only after a sampled loss.
   const predictedClose=leader!=null&&predictApproachProximity(a,leader);
   const tight=leader!=null&&(currentLoss||predictedClose||gapSeconds<requiredSeconds);
   // Handoff transfers airborne guidance, not an exclusive physical runway.
   const allowHandoff=i===0&&(stage==="Final"||!runwayBusy)&&!wakeWait&&!a.approach.runwayUnavailable;
   // A runway occupied NOW need not still be occupied at the future
   // handoff. Preserve the actual clearance check but only slow early
   // arrivals for a concrete nearby spacing issue or imminent handoff.
   const imminent=stage==="Final"||a.etaSeconds<=120;
   const predictedWakeWait=wakeWait&&at+a.etaSeconds*1000<slotAt;
   let speedIasKt=tight||runwayBusy&&imminent||predictedWakeWait?(stage==="Final"?170:stage==="Base"?190:200):null;
   if(leader&&tight&&(stage==="Downwind"||stage==="Base")){
    const available=leader.etaSeconds+requiredSeconds;
    const targetGs=a.remainingNm*3600/Math.max(1,available);
    const perf=performanceProfile(a.modelId,pinnedPerformanceVersion(a.approach));
    const floor=Math.max(stage==="Base"?180:190,(perf?.approachIAS??145)+20);
    const current=tasToCas(a.pose.groundSpeedKt,a.pose.altitudeFt);
    const target=tasToCas(targetGs,a.pose.altitudeFt);
    if(Number.isFinite(target)&&Number.isFinite(current))speedIasKt=Math.max(floor,Math.min(speedIasKt??200,current,target));
   }
   // Extend before the turn only for predicted merge deficit, not an actual local loss.
   let extendDownwindNm=0;
   if(stage==="Downwind"&&leader&&tight&&!currentLoss&&!predictedClose&&!a.approach.runwayUnavailable&&Number.isFinite(speedIasKt)){
    const gs=casToTas(speedIasKt,a.pose.altitudeFt),deficit=leader.etaSeconds+requiredSeconds-a.remainingNm*3600/gs;
    if(deficit>10&&Number.isFinite(gs))extendDownwindNm=Math.max(0,Math.min(MAX_DOWNWIND_EXTENSION_NM-(a.approach.downwindExtensionNm??0),Math.ceil(deficit*gs/7200*2)/2));
   }
   // Do not admit a trailing aircraft to a final handoff; delay before the minimum boundary.
   const hold=!allowHandoff&&(stage==="Final"&&(tight||predictedWakeWait||a.approach.runwayUnavailable)&&coords.alongNm<=APPROACH_HOLD_GATE_NM+1e-6&&coords.alongNm>=8.5||stage==="Base"&&(predictedClose||currentLoss||distance(a.pose,a.approach.points.intercept)<4&&(tight||a.approach.runwayUnavailable))||stage==="Downwind"&&(currentLoss||predictedClose&&gap<APPROACH_GAP_NM+1.5&&gapSeconds<requiredSeconds)||a.approach.runwayUnavailable&&(stage==="Entry"||stage==="Downwind"));
   results.push({id:a.id,key,position:i+1,leaderId:leader?.id??null,etaSeconds:a.etaSeconds,slotAt,runwayBusy,wakeWait,gapNm:gap,requiredMergeNm:merge?.requiredNm??null,requiredSeconds,gapSeconds,currentLoss,predictedClose,unresolved:!!currentLoss,command:{allowHandoff,hold,speedIasKt,extendDownwindNm:hold?0:extendDownwindNm},advisory:hold?"Sequencing hold":extendDownwindNm>0?"Extend downwind":a.approach.runwayUnavailable?"Arrival runway unavailable":runwayBusy?"Runway occupied":wakeWait?"Handoff interval":tight?"Speed restriction":i===0?"First in sequence":"Follow preceding arrival"});
  }
 }
 return results;
}

// A bounded one-dimensional forecast uses the same final speed envelope
// and acceleration as movement. Evaluate the whole remaining final rather
// than treating the leader's current speed as constant for only 90 seconds.
const FORECAST_STEP_S=5,FORECAST_LIMIT_S=360,TOUCHDOWN_NM=-MODELED_TOUCHDOWN_M/1852;
const VACATE_BUFFER_S=8;
export const FINAL_ESTIMATED_VACATE_S=65;
export function forecastFinal(row,command=null){
 let nm=row.nm,v=row.pose.groundSpeedKt,alt=row.pose.altitudeFt;
 const field=Number.isFinite(row.fieldFt)?row.fieldFt:alt-FINAL_GLIDE_FT_PER_NM*Math.max(0,nm-TOUCHDOWN_NM),samples=[{seconds:0,nm}],gateAt=nm<=3?0:null;
 let gate=gateAt,touchdown=null,decision=alt-field<=LANDING_DECISION_AGL_FT||nm<=LANDING_DECISION_ALONG_NM?0:null;
 for(let t=0;t<FORECAST_LIMIT_S&&nm>TOUCHDOWN_NM;t+=FORECAST_STEP_S){
  // Approach owns the outer final at nominal 180 IAS until the earliest
  // geometrically permitted Tower handoff. Tower's slower envelope applies
  // afterwards. This is a forecast, never a handoff or landing clearance.
  const dt=FORECAST_STEP_S,nominal=row.approachOwned&&nm>APPROACH_TOWER_NM?180:nm>4?Math.min(180,row.vapp+20):nm>2?row.vapp+8:row.vapp;
  const ias=finalSpeedTarget(row.vapp,nm,{altitudeFt:alt,groundSpeedKt:v},nominal,command);
  const nextAlt=Math.min(alt,Math.max(field,field+FINAL_GLIDE_FT_PER_NM*Math.max(0,nm-TOUCHDOWN_NM),alt-1200*dt/60));
  const desired=casToTas(ias,nextAlt),nextV=v+Math.max(-FINAL_SPEED_RATE_KT_S*dt,Math.min(FINAL_SPEED_RATE_KT_S*dt,desired-v));
  const next=nm-(v+nextV)/2*dt/3600;
  if(gate==null&&next<=3)gate=t+dt*(nm-3)/(nm-next);
  // Earlier modeled distance/altitude crossing predicts occupancy
  // pressure only; Tower still checks the actual AGL.
  if(decision==null){
   const times=[];
   if(next<=LANDING_DECISION_ALONG_NM)times.push(dt*(nm-LANDING_DECISION_ALONG_NM)/(nm-next));
   if(nextAlt-field<=LANDING_DECISION_AGL_FT&&nextAlt<alt)times.push(dt*(alt-field-LANDING_DECISION_AGL_FT)/(alt-nextAlt));
   if(times.length)decision=t+Math.max(0,Math.min(dt,...times));
  }
  if(next<=TOUCHDOWN_NM)touchdown=t+dt*(nm-TOUCHDOWN_NM)/(nm-next);
  nm=next;v=nextV;alt=nextAlt;samples.push({seconds:t+dt,nm});
 }
 return {samples,gateSeconds:gate??Infinity,decisionSeconds:decision??Infinity,touchdownSeconds:touchdown??Infinity};
}
function pairForecast(lead,follow,required){
 let gap=Infinity,conflictInSeconds=null;
 for(let i=0;i<Math.min(lead.samples.length,follow.samples.length);i++){
  const b=lead.samples[i],a=follow.samples[i];
  let seconds=b.seconds,d=a.nm-b.nm;
  if(seconds>lead.touchdownSeconds){
   if(!i)break;
   const prev=lead.samples[i-1],prevFollow=follow.samples[i-1],f=(lead.touchdownSeconds-prev.seconds)/(seconds-prev.seconds);
   d=(prevFollow.nm-prev.nm)+f*(d-(prevFollow.nm-prev.nm));seconds=lead.touchdownSeconds;
  }
  gap=Math.min(gap,d);
  if(d<required&&conflictInSeconds==null){
   const prev=i?follow.samples[i-1].nm-lead.samples[i-1].nm:d;
   conflictInSeconds=i&&prev>=required&&prev>d?lead.samples[i-1].seconds+(seconds-lead.samples[i-1].seconds)*(prev-required)/(prev-d):seconds;
  }
  if(seconds>=lead.touchdownSeconds)break;
 }
 return {gap,conflictInSeconds};
}
const previousInstruction=row=>Number.isFinite(row.command?.speedIasKt)?row.command:null;
// Snapshot all same-direction Approach and Tower finals once per phase.
// Only the follower gets a reduction; a leader may retain its current high
// speed until the release point, never accelerate to satisfy a follower.
export function coordinateFinalSpeeds(state){
 const groups=new Map(),commands=new Map(),rollouts=new Map();
 for(const t of state.tails){
  const r=state.records[t.flightKey],g=r?.groundPreview,p=g?.pose,l=g?.landing,a=g?.approach;
  if(l&&["Landing roll","Runway exit","Awaiting runway exit","Rollout unresolved"].includes(l.stage)){
   const key=r.destinationId+":"+l.plan.ident,now=l.lastAt??0;
   const predicted=l.exit?(l.exit.startedAt??l.touchdownAt)+(l.exit.clearMs??l.exit.durationMs):null;
   // An expired estimate is not a clearance.
   const until=Number.isFinite(predicted)&&predicted>now?predicted:now+FINAL_ESTIMATED_VACATE_S*1000;
   rollouts.set(key,Math.max(rollouts.get(key)??-Infinity,until));
  }
  const rw=l?.stage==="Final"?l.plan:!l&&a?.stage==="Final"?a.runway:null;
  if(!rw||!p?.airborne||![p.groundSpeedKt,p.altitudeFt,p.heading].every(Number.isFinite))continue;
  const c=finalCoordinates(rw,p),vapp=l?.plan?.vappIasKt??performanceProfile(t.modelId,pinnedPerformanceVersion(a))?.approachIAS;
  if(!Number.isFinite(c.alongNm)||c.alongNm<0||Math.abs(c.crossNm)>.35||Math.abs((p.heading-rw.heading+540)%360-180)>15||!Number.isFinite(vapp))continue;
  const key=r.destinationId+":"+rw.ident;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({id:t.id,modelId:t.modelId,pose:p,nm:c.alongNm,vapp,approachOwned:!l&&a?.stage==="Final",fieldFt:l?.plan?.fieldFt??a?.fieldFt,at:l?.lastAt??a?.lastAt??0,command:l?.speedInstruction??a?.speedInstruction});
 }
 for(const [key,rows] of groups){
  rows.sort((a,b)=>a.nm-b.nm||a.id-b.id);
  const first=rows[0],releaseAt=rollouts.get(key);
  if(Number.isFinite(releaseAt)&&first.nm>LANDING_DECISION_ALONG_NM){
   const baseline=forecastFinal(first,previousInstruction(first)),remaining=(releaseAt-first.at)/1000;
   if(baseline.decisionSeconds<remaining+VACATE_BUFFER_S){
    const instruction=selectFinalSpeedInstruction(first.vapp,first.nm,tasToCas(first.pose.groundSpeedKt,first.pose.altitudeFt),first.vapp);
    const prediction=forecastFinal(first,instruction);
    commands.set(first.id,{...instruction,reason:"Reduce for runway vacating traffic",predictedRunwayClearInSeconds:Math.max(0,remaining),predictedGateSeconds:Number.isFinite(prediction.gateSeconds)?prediction.gateSeconds:null,predictedDecisionSeconds:Number.isFinite(prediction.decisionSeconds)?prediction.decisionSeconds:null});
   }
  }
  for(let i=1;i<rows.length;i++){
   const a=rows[i],b=rows[i-1],gap=a.nm-b.nm,required=finalWakeGapNm(b.modelId,a.modelId),va=a.pose.groundSpeedKt,vb=b.pose.groundSpeedKt;
   const horizon=Math.min(90,b.nm*3600/Math.max(120,vb)),closing=Math.max(0,va-vb);
   const projectedGap=gap-closing*horizon/3600;
   const leadIas=tasToCas(vb,b.pose.altitudeFt),leadInstruction=selectFinalSpeedInstruction(b.vapp,b.nm,leadIas);
   const leadCommand=commands.get(b.id)??previousInstruction(b);
   const leadForecast=forecastFinal(b,leadCommand),baseline=forecastFinal(a,previousInstruction(a));
   const initial=pairForecast(leadForecast,baseline,required);
   const clearSeconds=leadForecast.touchdownSeconds+FINAL_ESTIMATED_VACATE_S;
   const runwayPressure=baseline.decisionSeconds<clearSeconds+VACATE_BUFFER_S;
   if(gap>required+1&&projectedGap>=required+.5&&initial.gap>=required+.75&&!runwayPressure)continue;
   // A previous restriction on a leader always wins over a follower's
   // request. Never cancel it or increase its speed.
   if(b.nm>FINAL_SPEED_RELEASE_NM&&leadInstruction.speedIasKt>b.vapp&&!leadCommand){
    commands.set(b.id,{...leadInstruction,reason:"Maintain speed until "+leadInstruction.untilNm+" NM",followerId:a.id});
   }
   const lead=forecastFinal(b,commands.get(b.id)??leadCommand),cap=tasToCas(vb,a.pose.altitudeFt),currentIas=tasToCas(va,a.pose.altitudeFt);
   const requested=gap<required+.5?a.vapp:Math.min(cap-5,runwayPressure?160:170,previousInstruction(a)?.speedIasKt??Infinity);
   let instruction=selectFinalSpeedInstruction(a.vapp,a.nm,currentIas,requested),prediction=forecastFinal(a,instruction),pair=pairForecast(lead,prediction,required);
   if(instruction.speedIasKt>a.vapp&&(pair.gap<required+.25||prediction.decisionSeconds<lead.touchdownSeconds+FINAL_ESTIMATED_VACATE_S+VACATE_BUFFER_S)){
    instruction=selectFinalSpeedInstruction(a.vapp,a.nm,currentIas,a.vapp);prediction=forecastFinal(a,instruction);pair=pairForecast(lead,prediction,required);
   }
   const recoverable=gap>=required-.001&&pair.gap>=required-.001;
   commands.set(a.id,{...instruction,leaderId:b.id,gapNm:gap,requiredNm:required,projectedGapNm:pair.gap,recoverable,conflictInSeconds:pair.conflictInSeconds,predictedGateSeconds:Number.isFinite(prediction.gateSeconds)?prediction.gateSeconds:null,predictedDecisionSeconds:Number.isFinite(prediction.decisionSeconds)?prediction.decisionSeconds:null,predictedRunwayClearInSeconds:Number.isFinite(lead.touchdownSeconds)?lead.touchdownSeconds+FINAL_ESTIMATED_VACATE_S:null,reason:runwayPressure?"Early reduction for runway occupancy":"Reduce for preceding arrival"});
  }
 }
 return commands;
}

// A projected loss that can still be resolved by speed is not a missed
// approach. Only the following final receives the instruction.
export function finalGoAroundReason(command){
 if(command?.leaderId==null)return null;
 if(command.gapNm<command.requiredNm-.001)return "Final wake spacing below minimum";
 if(command.projectedGapNm<command.requiredNm&&!command.recoverable&&(command.conflictInSeconds==null||command.conflictInSeconds<=30))return "Final spacing cannot be recovered by speed";
 return null;
}
