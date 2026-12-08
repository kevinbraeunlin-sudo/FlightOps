// POE-04 first outbound slice. Deterministic 1s game simulation, no real ATC.
// Local metre envelopes retain the accepted 5m/side aircraft dimensions.
// No future taxiway time reservation. A short physical stopping horizon is
// protected at each simultaneous step; aircraft can follow as space opens.
import {aircraftFootprint,footprintsOverlap} from "./aircraftFootprints.js";
import {getAircraft} from "./aircraft.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {buildSmoothGroundPlan,groundPrimitivePosition} from "./smoothGroundMotion.js";
import {physicalRunway} from "./runwayReservations.js";
export const LIVE_STEP_MS=1000;
const KT=.514444,EPS=1e-6,angle=(a,b)=>Math.abs((a-b+540)%360-180);
const project=(p,o)=>({x:(p.lng-o.lng)*111195*Math.cos(o.lat*Math.PI/180),y:(p.lat-o.lat)*111195});
export function liveGroundPath(points,modelId,speedKt,reverse=false){
 const plan=buildSmoothGroundPlan(points,speedKt,modelId,false,reverse?"reverse":"forward",1,1);
 let length=0;
 const parts=[...new Set(plan.segments.map(s=>s.p))].map(p=>{const row={p,start:length,end:length+p.length};length=row.end;return row;});
 return {parts,length,reverse,modelId,kin:taxiDynamics(modelId,reverse?0:1)};
}
function rowAt(path,s){return path.parts.find(r=>s<r.end-EPS)||path.parts.at(-1);}
export function livePose(path,s,speed=0){
 const row=rowAt(path,s),p=groundPrimitivePosition(row.p,Math.max(0,Math.min(row.p.length,s-row.start)));
 return {...p,heading:(p.heading+(path.reverse?180:0))%360,groundSpeedKt:speed/KT};
}
export function liveShape(p,modelId,origin){
 const m=getAircraft(modelId);return aircraftFootprint({...project(p,origin),heading:p.heading,lengthM:m?.lengthM,wingspanM:m?.wingspanM});
}
// Cover a complete path interval. On a straight piece an oriented swept
// rectangle is exact up to projection allowance. On rounded quadratic turns
// use the midpoint box expanded by maximum centre travel and rotational
// displacement (monotone tangent rotation). 2m projection/arc error allowance.
export function liveSweep(path,from,to,origin){
 const result=[],lo=Math.max(0,from),hi=Math.min(path.length,Math.max(lo,to));
 if(hi-lo<EPS)return [liveShape(livePose(path,lo),path.modelId,origin)];
 for(const row of path.parts){
  const a=Math.max(lo,row.start),b=Math.min(hi,row.end);if(b<=a)continue;
  const n=row.p.control?Math.max(1,Math.ceil((b-a)/4)):1;
  for(let i=0;i<n;i++){
   const x=a+(b-a)*i/n,y=a+(b-a)*(i+1)/n,m=(x+y)/2;
   const at=d=>{const q=groundPrimitivePosition(row.p,d-row.start);return {...q,heading:(q.heading+(path.reverse?180:0))%360};};
   const mid=at(m),r=liveShape(mid,path.modelId,origin),half=(y-x)/2;
   if(row.p.control){
    const turn=Math.max(angle(mid.heading,at(x).heading),angle(mid.heading,at(y).heading))*Math.PI/180;
    const pad=half+2*Math.hypot(r.halfLength,r.halfWidth)*Math.sin(turn/2)+2;r.halfLength+=pad;r.halfWidth+=pad;
   }else{r.halfLength+=half+.2;r.halfWidth+=.2;}
   result.push(r);
  }
 }
 result.push(liveShape(livePose(path,lo),path.modelId,origin),liveShape(livePose(path,hi),path.modelId,origin));
 return result;
}
const radius=r=>Math.hypot(r.halfLength,r.halfWidth);
const intersects=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2<=(radius(a)+radius(b))**2&&footprintsOverlap(a,b);
const hit=(a,b)=>a.some(x=>b.some(y=>intersects(x,y)));
export function liveRunwayIntrusion(pose,modelId,origin,barriers){return barriers.filter(r=>intersects(liveShape(pose,modelId,origin),r.shape)).map(r=>r.key??"unidentified");}
export function runwayBarriers(data,origin){
 return (data.features||[]).filter(f=>f.kind==="runway"&&!f.area&&f.geometry?.length>=2).flatMap(f=>{
  const keys=[...new Set(String(f.ref||"").split(/[\s/;,]+/).map(physicalRunway).filter(Boolean))];
  return f.geometry.slice(1).flatMap((b,i)=>{
   const a=f.geometry[i],x=project({lat:a.lat,lng:a.lon},origin),y=project({lat:b.lat,lng:b.lon},origin),dx=y.x-x.x,dy=y.y-x.y,len=Math.hypot(dx,dy);if(len<.1)return [];
   // Conservative 60m assumed pavement + 10m game margin, not surveyed width.
   return [{key:keys.length===1?keys[0]:null,shape:{x:(x.x+y.x)/2,y:(x.y+y.y)/2,u:{x:dx/len,y:dy/len},v:{x:dy/len,y:-dx/len},halfLength:len/2+10,halfWidth:40}}];
  });
 });
}
export function liveRunwayLimit(path,barriers,origin,selected){
 const shapes=barriers.map(b=>b.shape),own=physicalRunway(selected);
 if(!shapes.length)return {distance:0,kind:"unknown runway geometry"};
 if(hit([liveShape(livePose(path,0),path.modelId,origin)],shapes))return {distance:0,kind:"already inside runway protection"};
 // Inspect successive swept portions. Never cross any runway without Tower.
 // 2m resolution, stop at last fully clear interval boundary.
 for(let a=0;a<path.length-EPS;a+=2){const b=Math.min(path.length,a+2),s=liveSweep(path,a,b,origin);const touching=barriers.filter(r=>hit(s,[r.shape]));if(touching.length)return {distance:a,kind:!path.reverse&&own&&touching.every(r=>r.key===own)?"holding point":"runway crossing required"};}
 return {distance:path.length,kind:path.reverse?"pushback complete":"runway entry not verified"};
}
const stopping=(v,brake)=>v*v/(2*brake);
function speedLimit(path,s,end){
 let limit=Math.sqrt(Math.max(0,2*path.kin.deceleration*(end-s)));
 for(const r of path.parts){if(r.end<=s+EPS||r.start>end)continue;
  const d=Math.max(0,r.start-s);limit=Math.min(limit,Math.sqrt(r.p.cap*r.p.cap+2*path.kin.deceleration*d));
 }
 return limit;
}
function travel(v,w,brake){return w===0&&v<brake?v*v/(2*brake):(v+w)/2;}
function stoppingSweep(v,origin){
 if(!v.path)return [liveShape(v.pose,v.modelId,origin)];
 return liveSweep(v.path,v.s,Math.min(v.end,v.s+stopping(v.v,v.path.kin.deceleration)),origin);
}
// Broad phase indexes all current braking envelopes in 100m cells.
function spatialIndex(){
 const cells=new Map(),cell=100;
 const keys=r=>{const d=radius(r),out=[];for(let x=Math.floor((r.x-d)/cell);x<=Math.floor((r.x+d)/cell);x++)for(let y=Math.floor((r.y-d)/cell);y<=Math.floor((r.y+d)/cell);y++)out.push(x+":"+y);return out;};
 return {add(id,shapes){for(const r of shapes)for(const k of keys(r)){if(!cells.has(k))cells.set(k,[]);cells.get(k).push({id,r});}},
  blocker(id,shapes){for(const r of shapes){const seen=new Set();for(const k of keys(r))for(const x of cells.get(k)||[]){if(x.id===id||seen.has(x.r))continue;seen.add(x.r);if(intersects(r,x.r))return x.id;}}return null;}};
}
// All decisions start from the same authoritative pose snapshot. Stable
// priority by ready time and ID; each accepted step protects its complete
// travel + braking corridor against all other current braking corridors.
export function stepLiveGround(vehicles,origin){
 const index=spatialIndex(),priority=[],result=[];
 for(const a of vehicles)index.add(a.id,stoppingSweep(a,origin));
 for(const a of [...vehicles].sort((a,b)=>(a.priority??Infinity)-(b.priority??Infinity)||a.id-b.id)){
  if(!a.path){result.push({...a,movedM:0});continue;}
  const {path,s,v,end}=a,{acceleration:acc,deceleration:brake}=path.kin,remaining=end-s;
  if(remaining< -EPS||v<0)throw Error("Invalid live ground state");
  const min=Math.max(0,v-brake),max=Math.min(v+acc,path.reverse?4*KT:path.kin.straightKt*KT);
  const check=(w,reserve=true)=>{
   const d=travel(v,w,brake),next=s+d,stop=next+stopping(w,brake);
   if(stop>end+EPS||w>speedLimit(path,next,end)+1e-6)return {ok:false,reason:"path speed / stop limit",d,next};
   const shapes=liveSweep(path,s,Math.min(end,stop),origin),padded=reserve?shapes.map(r=>({...r,halfLength:r.halfLength+.35,halfWidth:r.halfWidth+.35})):shapes;
   let blocker=index.blocker(a.id,padded);
   if(reserve&&blocker==null)for(const p of priority){if(p.id!==a.id&&angle(a.pose.heading,p.heading)>40&&angle(a.pose.heading,p.heading)<140&&hit(padded,p.shapes)){blocker=p.id;break;}}
   return {ok:blocker==null,blocker,shapes,d,next,reason:blocker==null?null:"aircraft protection area"};
  };
  if(remaining<=.05&&v<.001&&remaining>=stopping(v,brake)-EPS){
   // Finish the final centimetres with a bounded brake-to-stop + triangular
   // crawl inside this step, rather than snapping to the end of the path.
   const rest=Math.max(0,remaining-stopping(v,brake)),peak=Math.sqrt(2*rest/(1/acc+1/brake));
   const duration=v/brake+peak/acc+peak/brake,shapes=liveSweep(path,s,end,origin);
   if(duration<=1&&index.blocker(a.id,shapes)==null){index.add(a.id,shapes);result.push({...a,s:end,v:0,pose:livePose(path,end,0),movedM:Math.max(0,remaining),complete:true,reason:null,blocker:null});continue;}
  }
  let w=max,c=check(w);
  if(!c.ok){
   const limited=c;let lo=min,hi=max,low=check(lo,false);
   if(!low.ok){
    if(v>EPS)throw Error("Braking envelope invariant failed for aircraft "+a.id);
    // Initial parked box overlaps are diagnostics, not permission to move.
    result.push({...a,v:0,movedM:0,blocker:low.blocker??limited.blocker??null,reason:low.reason||limited.reason,complete:false});continue;
   }
   for(let i=0;i<16;i++){const m=(lo+hi)/2,z=check(m);if(z.ok){lo=m;low=z;}else hi=m;}
   w=lo;c={...low,reason:limited.reason,blocker:limited.blocker??null};
  }
  index.add(a.id,c.shapes);
  // Local moving crossing priority only. Do not claim a lead corridor if
  // any other current stopping envelope already occupies it; no junction ID.
  if(c.d>.01&&w>.1){const ahead=liveSweep(path,s,Math.min(end,c.next+stopping(w,brake)+35),origin);if(index.blocker(a.id,ahead)==null)priority.push({id:a.id,heading:a.pose.heading,shapes:ahead});}
  const complete=end-c.next<=EPS&&w<=EPS;
  result.push({...a,s:c.next,v:w,pose:livePose(path,c.next,w),movedM:c.d,complete,reason:complete?null:c.reason,blocker:complete?null:c.blocker});
 }
 return result;
}
