import {positionOnFlight} from "./dispatcher.js";
// Rendering only: no dispatcher state mutations, no extrapolation across stale snapshots.
export function motionTime(clock,wall){
 if(!clock)return null;
 return clock.at+(clock.running?Math.max(0,Math.min(1500,wall-clock.wall)):0);
}
export function animatedAircraft(a,clock,wall){
 const at=motionTime(clock,wall),f=a.motionFlight;
 if(!f||at===null)return a;
 const t=Math.max(f.departure,Math.min(f.arrival,at));
 // Do not anticipate a runway change before the dispatcher locks it.
 const p=positionOnFlight(f,t);
 return {...a,...p};
}
