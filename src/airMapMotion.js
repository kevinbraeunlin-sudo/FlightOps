// Presentation only: interpolate between confirmed POE airborne poses.
// No extrapolation, no new flight engine, no checkpoint or ATC mutations.
import {distance,interpolate} from "./runwayPlanning.js";
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const MAX_SIM_GAP_MS=30000,MAX_BLEND_MS=8000;
const fields=["altitudeFt","aglFt","groundSpeedKt","iasKt","indicatedSpeedKt"];
const headingDelta=(a,b)=>((b-a+540)%360+360)%360-180;
const valid=a=>a?.airborne===true&&typeof a.airMotion?.key==="string"&&Number.isFinite(a.airMotion.at)&&[a.lat,a.lng,a.heading].every(Number.isFinite)&&Math.abs(a.lat)<=90&&Math.abs(a.lng)<=180;
function geometry(a){
 return {lat:a.lat,lng:a.lng,heading:a.heading,...Object.fromEntries(fields.filter(k=>Number.isFinite(a[k])).map(k=>[k,a[k]]))};
}
function sample(row,wall){
 const u=clamp((wall-row.wall)/row.duration,0,1);
 if(u===1)return geometry(row.to);
 if(u===0)return row.from;
 const p={...interpolate(row.from,row.to,u),heading:((row.from.heading+headingDelta(row.from.heading,row.to.heading)*u)%360+360)%360};
 for(const k of fields)if(Number.isFinite(row.from[k])&&Number.isFinite(row.to[k]))p[k]=row.from[k]+(row.to[k]-row.from[k])*u;
 return p;
}
export function createAirMotionSampler(){
 const rows=new Map();let epoch=null;
 function sync(clock){
  if(epoch!==clock?.epoch||!clock?.airRunning){rows.clear();epoch=clock?.epoch;}
 }
 function sampler(a,clock,wall){
  sync(clock);
  if(!clock?.airRunning||!valid(a)||!Number.isFinite(wall)){if(a)rows.delete(a.id);return a;}
  const m=a.airMotion;let row=rows.get(a.id);
  const reset=()=>{rows.set(a.id,{to:a,from:geometry(a),wall,duration:1});return a;};
  if(!row||row.to.airMotion.key!==m.key||m.at<row.to.airMotion.at||row.to.modelId!==a.modelId)return reset();
  if(m.at!==row.to.airMotion.at){
   const dt=m.at-row.to.airMotion.at,rate=Math.max(.01,Number.isFinite(clock.rate)?clock.rate:1);
   // Large catch-up/clock jumps are not an observed flight trajectory.
   // Also reject impossible positional discontinuities even on the same flight.
   const speed=Math.max(0,row.to.groundSpeedKt||0,a.groundSpeedKt||0);
   if(dt>MAX_SIM_GAP_MS||distance(row.to,a)>Math.max(.05,(speed+100)*dt/3600000))return reset();
   const current=sample(row,wall);
   const duration=clamp(Math.max(dt/rate,wall-row.wall),100,MAX_BLEND_MS);
   row={to:a,from:current,wall,duration};rows.set(a.id,row);
  }else if(a.lat!==row.to.lat||a.lng!==row.to.lng||a.heading!==row.to.heading)return reset();
  if(row.sampleWall!==wall){row.samplePose=sample(row,wall);row.sampleWall=wall;}
  // Keep the latest presentation flags/labels; share only the sampled pose.
  return {...a,...row.samplePose};
 }
 sampler.retain=(aircraft,clock,wall)=>{
  sync(clock);
  if(!clock?.airRunning)return;
  const active=new Set();
  for(const a of aircraft??[])if(valid(a)){active.add(a.id);sampler(a,clock,wall);}
  for(const id of rows.keys())if(!active.has(id))rows.delete(id);
 };
 return sampler;
}
