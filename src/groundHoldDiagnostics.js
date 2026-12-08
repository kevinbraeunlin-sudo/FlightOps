// Read-only diagnostics for existing committed departure holds. Never issue clearance.
import {buildGroundPlan} from "./groundMovement.js";
import {smoothGroundPosition} from "./smoothGroundMotion.js";
const cache=new WeakMap();
function relativeHolds(g){
 if(!g||g.version!==4||!g.runwayHold)return [];
 if(cache.has(g))return cache.get(g);
 let rows=[];
 try{
  const plan=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,g.runwayHold),offset=plan.reverse?.durationMs||0;
  rows=plan.forward.segments.filter(s=>s.phase==="Hold short"&&["junction","runway"].includes(s.holdKind)).map(s=>{
   const p=smoothGroundPosition(plan.forward,(s.start+s.end)*500);
   return {kind:s.holdKind,startMs:offset+s.start*1000,endMs:offset+s.end*1000,partIndex:s.holdPartIndex,fraction:s.holdFraction,lat:p.lat,lng:p.lng};
  });
 }catch{return [];}
 cache.set(g,rows);return rows;
}
export function departureHoldTimeline(f){
 if(!Number.isFinite(f?.departure))return [];
 return relativeHolds(f.groundDeparture).map(({startMs,endMs,...row})=>({...row,start:f.departure+startMs,end:f.departure+endMs,waitMs:endMs-startMs}));
}
export function departureHoldAt(f,at){
 if(!Number.isFinite(at))return null;
 const h=departureHoldTimeline(f).find(h=>at>=h.start&&at<h.end);
 return h?{...h,remainingMs:h.end-at,elapsedMs:at-h.start}:null;
}
