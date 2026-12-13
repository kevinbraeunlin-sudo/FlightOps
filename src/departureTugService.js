// Regular mapped departures share stand-transfer service clock and geometry.
import {TUG_SERVICE_WINDOW_MS,towEngagement,towTugHeading} from "./towTugPose.js";
import {liveGroundPath} from "./liveAircraftGround.js";
import {towMotionSnapshot} from "./towMapMotion.js";
export function beginDepartureTug(g,at){
 g.tugService={version:1,stage:"Coupling tug",startedAt:at,until:at+TUG_SERVICE_WINDOW_MS};
}
export function departureTugWaiting(g){return g?.stage==="Pushback"&&["Coupling tug","Disconnecting tug"].includes(g.tugService?.stage);}
export function finishDepartureTugPush(g,at){
 g.tugService={...g.tugService,stage:"Disconnecting tug",until:at+TUG_SERVICE_WINDOW_MS};
}
// Presentation-only compiled geometry. Exact content keys also work across
// JSON checkpoints; current speed, progress and service clocks are never cached.
// Bound both route size and the number of retained compiled paths.
const markerPaths=new Map(),MAX_MARKER_PATHS=16,MAX_CACHED_POINTS=512;
function departureMarkerPath(points,modelId,speedKt){
 if(points.length>MAX_CACHED_POINTS)return liveGroundPath(points,modelId,speedKt,true);
 const key=JSON.stringify([modelId,speedKt,points]);
 if(markerPaths.has(key)){
  const path=markerPaths.get(key);
  markerPaths.delete(key);markerPaths.set(key,path);
  return path;
 }
 const path=liveGroundPath(points,modelId,speedKt,true);
 if(markerPaths.size>=MAX_MARKER_PATHS)markerPaths.delete(markerPaths.keys().next().value);
 markerPaths.set(key,path);
 return path;
}
export function departureTugMarker(g,t,at,scheduled){
 if(g?.stage!=="Pushback"||!g.reverse?.length||!g.motion)return null;
 const service=g.tugService,phase=service?.stage??"Pushback";
 const path=departureMarkerPath(g.reverse,t.modelId,g.speedKt),s=g.motion.s;
 const job={airportId:t.airportId,aircraftId:t.id,requestedAt:service?.startedAt??g.startedAt??scheduled,leg:0,s,v:g.motion.v,plan:{paths:[path]}};
 return {phase,towEngagement:service?towEngagement(service,at):1,towTugHeading:towTugHeading(path,s,t.modelId),towMotion:towMotionSnapshot(job,at)};
}
export function validDepartureTug(g,at){
 const t=g?.tugService;if(t==null)return true;
 if(t.version!==1||g.stage!=="Pushback"||g.mode!=="pushback"||!g.motion||!Number.isSafeInteger(t.startedAt)||t.startedAt>at||!["Coupling tug","Pushback","Disconnecting tug"].includes(t.stage))return false;
 if(t.stage==="Pushback")return t.until==null&&!g.motion.complete;
 return Number.isSafeInteger(t.until)&&t.until>=at&&t.until<=at+TUG_SERVICE_WINDOW_MS&&g.motion.v===0&&(t.stage==="Coupling tug"?g.motion.s===0&&!g.motion.complete&&t.until===t.startedAt+TUG_SERVICE_WINDOW_MS:g.motion.complete&&Math.abs(g.motion.s-g.motion.end)<1e-5);
}
