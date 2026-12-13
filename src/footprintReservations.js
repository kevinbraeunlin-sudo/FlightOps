// Experimental full-day lab only. Prospective time-space separation, not live ATC.
// Preserve committed trajectory times. Straight swept rectangles; turns use
// conservative full-radius bounds. Existing runway/corridor/stand checks remain.
import {aircraftFootprint,footprintsOverlap} from "./aircraftFootprints.js";
import {getAircraft} from "./aircraft.js";
import {gameTugForAircraft} from "./groundVehicles.js";
import {buildGroundPlan} from "./groundMovement.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";

const project=(p,data)=>({x:(p.lng-data.lng)*111195*Math.cos(data.lat*Math.PI/180),y:(p.lat-data.lat)*111195});
const cache=new WeakMap(),STEP=2000;
export function groundFootprintWindows(g,data,arrival,includeDepartureTug=false){
 if(!g||g.blocked||!Number.isFinite(g.durationMs)||!Number.isFinite(data?.lat)||!Number.isFinite(data?.lng))return null;
 let byData=cache.get(g);if(!byData){byData=new WeakMap();cache.set(g,byData);}
 const old=byData.get(data);if(old&&old.arrival===arrival&&old.includeDepartureTug===includeDepartureTug)return old.rows;
 const model=getAircraft(g.modelId);
 if(!Number.isFinite(model?.lengthM)||!Number.isFinite(model?.wingspanM))return null;
 let plan;
 try{plan=arrival?buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version,g.dynamicsVersion??0):buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,g.runwayHold??null);}catch{return null;}
 const rows=[],control=arrival?null:g.trafficControl;
 const tug=!arrival&&includeDepartureTug?gameTugForAircraft(model):null;
 const actual=t=>control&&t>control.pushMs?control.pushMs+(t-control.pushMs)*100/control.scale:t;
 const collect=(part,offset)=>{
  for(const s of part.segments){
   if(!s.p||!Number.isFinite(s.v0)||!Number.isFinite(s.v1))return false;
   const start=s.start*1000,end=s.end*1000,n=Math.max(1,Math.ceil((end-start)/STEP));
   for(let i=0;i<n;i++){
    const a=start+(end-start)*i/n,b=start+(end-start)*(i+1)/n,mid=(a+b)/2;
    const p=smoothGroundPosition({segments:[s],durationMs:Math.ceil(end)},mid);
    if(!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||!Number.isFinite(p.heading))return false;
    // Max path travel from midpoint, plus 2m projection/rounding allowance.
    const extra=Math.max(s.v0,s.v1)*(b-a)/2000+2;
    const r=aircraftFootprint({...project(p,data),heading:p.heading,lengthM:model.lengthM,wingspanM:model.wingspanM},5);
    // A mapped pushback (including stationary coupling/withdrawal segments)
    // can project a tractor beyond the nose. Use a symmetric conservative
    // extension before rotation padding. Ordinary taxi and arrivals unchanged.
    if(tug&&s.p.phase==="Pushback")r.halfLength+=4+tug.lengthM;
    // Rotating footprint lies within its circumscribed circle; square covers it.
    if(s.p.control||s.pivot){const radius=Math.hypot(r.halfLength,r.halfWidth)+extra;r.halfLength=radius;r.halfWidth=radius;}
    else{r.halfLength+=extra;r.halfWidth+=2;}
    const lo=Math.max(0,actual(offset+a)),hi=Math.min(g.durationMs,actual(offset+b));
    if(hi>lo)rows.push({start:lo,end:hi,shape:r});
   }
  }return true;
 };
 if(plan.forward){if(plan.reverse&&!collect(plan.reverse,0)||!collect(plan.forward,plan.reverse?.durationMs||0))return null;}
 else if(!collect(plan,0))return null;
 if(!rows.length)return null;
 rows.at(-1).end=g.durationMs;
 byData.set(data,{arrival,includeDepartureTug,rows});return rows;
}
// Sorted time windows; compare only overlapping time intervals.
export function footprintWindowConflict(a,at,b,bt){
 let i=0,j=0,first=null,lastOverlapEnd=-Infinity;
 while(i<a.length&&j<b.length){
  const x=a[i],y=b[j],xs=x.start+at,xe=x.end+at,ys=y.start+bt,ye=y.end+bt;
  if(xs<ye&&ys<xe){
   const dx=x.shape.x-y.shape.x,dy=x.shape.y-y.shape.y,r=Math.hypot(x.shape.halfLength,x.shape.halfWidth)+Math.hypot(y.shape.halfLength,y.shape.halfWidth);
   if(dx*dx+dy*dy<=r*r&&footprintsOverlap(x.shape,y.shape)){
    const overlapStart=Math.max(xs,ys);
    if(first&&overlapStart>lastOverlapEnd+1e-5)return first;
    if(!first)first={candidate:{start:xs,end:xe},committed:{start:ys,end:ye}};
    else{first.candidate.end=Math.max(first.candidate.end,xe);first.committed.end=Math.max(first.committed.end,ye);}
    lastOverlapEnd=Math.max(lastOverlapEnd,Math.min(xe,ye));
   }
  }
  if(xe<=ye)i++;else j++;
 }
 return first;
}
export function createFootprintPlanner(ground={}){
 // Unsupported geometry must not silently switch back to node reservations or grant clearance.
 const unknown=(start,g)=>{const end=start+(Number.isFinite(g?.durationMs)?Math.max(1,g.durationMs):2700000);return {candidate:{start,end,node:"afc:unsupported"},committed:{start,end,node:"afc:unsupported"},unsupported:true};};
 return {footprints:true,check(g,start,airportId,aircraftId,flights,arrival=false){
  const data=ground[airportId],wanted=groundFootprintWindows(g,data,arrival);
  if(!wanted)return unknown(start,g);
  let first=null;
  for(const f of flights||[]){
   if(f.aircraftId==null||f.aircraftId===aircraftId)continue;
   for(const [a,p,t,inbound] of [[f.origin,f.groundDeparture,f.departure,false],[f.destination,f.groundArrival,f.arrival-(f.groundArrival?.durationMs||0),true]]){
    if(a?.id!==airportId||!p||p.blocked||!Number.isFinite(t)||t>=start+g.durationMs||t+p.durationMs<=start)continue;
    const other=groundFootprintWindows(p,data,inbound);
    if(!other)return unknown(start,g);
    const hit=footprintWindowConflict(wanted,start,other,t);
    if(hit&&(!first||hit.candidate.start<first.candidate.start||hit.candidate.start===first.candidate.start&&hit.committed.end>first.committed.end)){
     const node="aircraft:"+f.aircraftId+":"+f.departure+":"+(inbound?"in":"out");
     first={candidate:{...hit.candidate,node},committed:{...hit.committed,node}};
    }
   }
  }
  return first;
 }};
}
