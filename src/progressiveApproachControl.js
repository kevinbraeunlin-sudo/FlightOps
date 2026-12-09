// POE-06 Approach II: per-airport physical-runway sequencing, game-only parameters.
import {distance,offset} from "./runwayPlanning.js";
import {physicalRunway} from "./runwayIdentity.js";
import {wakeCategory,wakeSeconds} from "./progressiveTower.js";
import {approachActive,finalCoordinates} from "./progressiveApproach.js";
export const APPROACH_GAP_NM=3,APPROACH_VERTICAL_FT=1000,APPROACH_HOLD_GATE_NM=10;
export const approachRunwayKey=a=>a?.destinationId==null||!physicalRunway(a?.runway?.ident)?null:String(a.destinationId)+":"+physicalRunway(a.runway.ident);
function remaining(a,p){
 if(a.stage==="Final")return Math.max(0,finalCoordinates(a.runway,p).alongNm-8);
 if(a.stage==="Hold")return 20; // deterministic estimate, not a touchdown ETA
 if(a.stage==="Base")return distance(p,a.points.intercept)+5;
 if(a.stage==="Downwind")return distance(p,a.points.base)+distance(a.points.base,a.points.intercept)+5;
 return distance(p,a.points.start)+distance(a.points.start,a.points.base)+distance(a.points.base,a.points.intercept)+5;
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
export function coordinateApproaches(traffic,history,owners,at){
 const groups=new Map(),results=[];
 for(const a of traffic){
  if(!approachActive(a.approach))continue;
  const key=approachRunwayKey(a.approach);if(!key)continue;
  const row={...a,key,remainingNm:remaining(a.approach,a.pose)};
  row.etaSeconds=row.remainingNm/Math.max(150,a.pose.groundSpeedKt)*3600;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
 }
 for(const [key,rows] of groups){
  rows.sort((a,b)=>priority(a)-priority(b)||a.etaSeconds-b.etaSeconds||a.approach.startedAt-b.approach.startedAt||a.id-b.id);
  for(let i=0;i<rows.length;i++){
   const a=rows[i],leader=rows[i-1],stage=a.approach.stage,coords=finalCoordinates(a.approach.runway,a.pose);
   const last=history.filter(h=>approachRunwayKey(h)===key&&h.at<=at).sort((a,b)=>b.at-a.at)[0];
   const slotAt=last?last.at+1000*wakeSeconds(wakeCategory(last.modelId),wakeCategory(a.modelId)):null;
   const runwayBusy=owners.some(o=>o.key===key&&o.id!==a.id);
   const wakeWait=slotAt!=null&&at<slotAt;
   const gap=leader?distance(a.pose,leader.pose):null;
   const verticalGap=leader?Math.abs(a.pose.altitudeFt-leader.pose.altitudeFt):null;
   const currentLoss=leader!=null&&gap<APPROACH_GAP_NM&&verticalGap<APPROACH_VERTICAL_FT;
   const gapSeconds=leader?a.etaSeconds-leader.etaSeconds:null;
   const requiredSeconds=leader?wakeSeconds(wakeCategory(leader.modelId),wakeCategory(a.modelId)):null;
   // Detect closure before the Base-to-Final merge, not only after a sampled loss.
   const predictedClose=leader!=null&&predictApproachProximity(a,leader);
   const tight=leader!=null&&(currentLoss||predictedClose||gapSeconds<requiredSeconds);
   const allowHandoff=i===0&&!runwayBusy&&!wakeWait&&!a.approach.runwayUnavailable;
   // A runway occupied NOW need not still be occupied at the future
   // handoff. Preserve the actual clearance check but only slow early
   // arrivals for a concrete nearby spacing issue or imminent handoff.
   const imminent=stage==="Final"||a.etaSeconds<=120;
   const predictedWakeWait=wakeWait&&at+a.etaSeconds*1000<slotAt;
   const speedIasKt=tight||runwayBusy&&imminent||predictedWakeWait?(stage==="Final"?170:stage==="Base"?190:200):null;
   // Do not admit a trailing aircraft to a final handoff; delay before the minimum boundary.
   const hold=!allowHandoff&&(stage==="Final"&&coords.alongNm<=APPROACH_HOLD_GATE_NM+1e-6&&coords.alongNm>=8.5||stage==="Base"&&(predictedClose||currentLoss||distance(a.pose,a.approach.points.intercept)<4&&(tight||a.approach.runwayUnavailable))||stage==="Downwind"&&(currentLoss||predictedClose&&gap<APPROACH_GAP_NM+1.5&&gapSeconds<requiredSeconds)||a.approach.runwayUnavailable&&(stage==="Entry"||stage==="Downwind"));
   results.push({id:a.id,key,position:i+1,leaderId:leader?.id??null,etaSeconds:a.etaSeconds,slotAt,runwayBusy,wakeWait,gapNm:gap,requiredSeconds,gapSeconds,currentLoss,predictedClose,unresolved:!!currentLoss,command:{allowHandoff,hold,speedIasKt},advisory:hold?"Sequencing hold":a.approach.runwayUnavailable?"Arrival runway unavailable":runwayBusy?"Runway occupied":wakeWait?"Handoff interval":tight?"Speed restriction":i===0?"First in sequence":"Follow preceding arrival"});
  }
 }
 return results;
}
