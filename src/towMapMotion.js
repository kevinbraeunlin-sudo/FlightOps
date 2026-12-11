// Presentation-only motion between confirmed tow checkpoints. Never predict
// ground clearance or advance the authoritative lifecycle from the renderer.
import {livePose} from "./liveAircraftGround.js";
import {towTugHeading} from "./towTugPose.js";
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function towMotionSnapshot(job,at){
 return {key:job.airportId+":"+job.aircraftId+":"+job.requestedAt,at,leg:job.leg,s:job.s,v:job.v,paths:job.plan.paths};
}
function traveled(m){return m.paths.slice(0,m.leg).reduce((sum,p)=>sum+p.length,0)+m.s;}
function sample(row,wall){
 const u=clamp((wall-row.wall)/row.duration,0,1),from=row.from,to=row.to;
 if(u===1)return to;
 const motion=to.towMotion,paths=motion.paths;
 let s=from.distance+(traveled(motion)-from.distance)*u,leg=0;
 while(leg<paths.length-1&&s>=paths[leg].length){s-=paths[leg].length;leg++;}
 const path=paths[leg],v=from.v+(motion.v-from.v)*u;
 const engagement=from.engagement+((to.towEngagement??1)-from.engagement)*u;
 return {...to,...livePose(path,clamp(s,0,path.length),v),towEngagement:engagement,towTugHeading:towTugHeading(path,clamp(s,0,path.length),path.modelId),towMotion:{...motion,leg,s:clamp(s,0,path.length),v}};
}
const point=a=>({distance:traveled(a.towMotion),v:a.towMotion.v,engagement:a.towEngagement??1});
export function createTowMotionSampler(){
 const rows=new Map();let epoch=null;
 return (a,clock,wall)=>{
  if(epoch!==clock?.epoch){rows.clear();epoch=clock?.epoch;}
  const m=a?.towMotion;
  if(!m){if(a)rows.delete(a.id);return a;}
  // Pausing, time jumps and first display snap only to a confirmed pose.
  if(!clock?.towRunning||!Number.isFinite(wall)){rows.delete(a.id);return a;}
  let r=rows.get(a.id);
  if(!r||r.to.towMotion.key!==m.key||m.at<r.to.towMotion.at){
   rows.set(a.id,{to:a,from:point(a),wall,duration:1});return a;
  }
  const old=r.to.towMotion;
  if(m.at!==old.at||m.leg!==old.leg||m.s!==old.s||m.v!==old.v||a.towEngagement!==r.to.towEngagement){
   const current=sample(r,wall),start=point(current),end=traveled(m);
   if(end<start.distance-1e-5){rows.set(a.id,{to:a,from:point(a),wall,duration:1});return a;}
   // At high sim rates checkpoint deltas can span several seconds. Blend
   // over the corresponding wall interval, with a bounded visual lag.
   // Match observed checkpoint arrival cadence as well as game-clock time.
   // Slow devices interpolate the larger confirmed delta over the real interval
   // instead of sprinting then waiting; never extrapolate past confirmed pose.
   const duration=clamp(Math.max((m.at-old.at)/Math.max(.01,clock.rate||1),wall-r.wall),100,5000);
   r={to:a,from:start,wall,duration};rows.set(a.id,r);
  }
  const p=sample(r,wall);
  // Preserve current presentation flags (e.g. toggling aircraft/tug layers)
  // even when both layers request the same sample in a frame.
  return {...a,lat:p.lat,lng:p.lng,heading:p.heading,groundSpeedKt:p.groundSpeedKt,towEngagement:p.towEngagement,towTugHeading:p.towTugHeading};
 };
}
