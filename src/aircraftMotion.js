import {positionOnFlight} from "./dispatcher.js";
// Ground detail threshold in equivalent 512px vector zoom; low aircraft hidden on overview.
export function aircraftVisibleAtZoom(a,zoom,detailZoom=12){
 if(zoom>=detailZoom)return true;
 if(a.parked||a.airborne===false||["Parked","Turnaround","Pushback","Taxi-out","Line-up","Takeoff","Landing","Taxi-in"].includes(a.phase))return false;
 if(a.airborne!==true)return false;
 if(["Descent","Approach","Downwind","Base","Final"].includes(a.phase))return true;
 return Number.isFinite(a.aglFt)?a.aglFt>=1000:Number.isFinite(a.altitudeFt)&&a.altitudeReference==="REL"?a.altitudeFt>=1000:false;
}
// Rendering only: no dispatcher state mutations, no extrapolation across stale snapshots.
export function motionTime(clock,wall){
 if(!clock)return null;
 const at=clock.at+(clock.running?Math.max(0,Math.min(1500,wall-clock.wall))*(clock.rate??1):0);
 return Number.isFinite(clock.limit)?Math.min(at,clock.limit):at;
}
export function animatedAircraftAt(a,at,clock=null,wall=null){
 if(a.towMotion&&clock?.towSampler)return clock.towSampler(a,clock,wall);
 const f=a.motionFlight;
 if(!f||at===null)return a;
 const t=Math.max(f.departure,Math.min(f.arrival,at));
 // Do not anticipate a runway change before the dispatcher locks it.
 const p=positionOnFlight(f,t);
 return {...a,...p};
}

export function animatedAircraft(a,clock,wall){return animatedAircraftAt(a,motionTime(clock,wall),clock,wall);}
export function createMotionSampler(){
 let epoch=null,last=null;
 return (clock,wall)=>{
  if(!clock){last=null;epoch=null;return null;}
  if(epoch!==clock.epoch){epoch=clock.epoch;last=null;}
  const at=motionTime(clock,wall);last=last==null?at:Math.max(last,at);
  if(Number.isFinite(clock.limit))last=Math.min(last,clock.limit);
  return last;
 };
}

// Parked aircraft refresh on snapshot and viewport changes, not every frame.
export function isAnimatedMotion(a,clock){return !!(clock?.towRunning&&a?.towMotion||clock?.running&&a?.motionFlight);}
export function hasAnimatedMotion(aircraft,clock){return !!aircraft?.some(a=>isAnimatedMotion(a,clock));}
export function frameAircraft(aircraft,clock,animatedOnly=false){
 return animatedOnly?(aircraft??[]).filter(a=>isAnimatedMotion(a,clock)):aircraft??[];
}
