import {flightMotionPlan} from "./flightPerformance.js";
import {airTrackPosition,roundedAirTrackV4} from "./airborneTrack.js";
import {distance,interpolate} from "./runwayPlanning.js";
export const emptyFlightPath={type:"FeatureCollection",features:[]};
export const flightPhaseColor=phase=>({Takeoff:"#ffd34f",Climb:"#ffd34f",Cruise:"#b5a0ff","En route":"#b5a0ff",Descent:"#68d9f9",Approach:"#68d9f9",Downwind:"#68d9f9",Base:"#68d9f9",Final:"#66e5ac",Landing:"#66e5ac"})[phase]??"#b5a0ff";
function feature(phase,points,index,estimated=false){
 const coordinates=points.filter(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng)).map(p=>[p.lng,p.lat]);
 if(coordinates.length<2)return null;
 const lines=[[coordinates[0]]];
 for(let i=1;i<coordinates.length;i++){
  const a=coordinates[i-1],b=coordinates[i],d=b[0]-a[0];
  if(Math.abs(d)>180){
   const unwrapped=b[0]+(d>0?-360:360),edge=d>0?-180:180,t=(edge-a[0])/(unwrapped-a[0]),lat=a[1]+(b[1]-a[1])*t;
   lines.at(-1).push([edge,lat]);lines.push([[-edge,lat],b]);
  }else lines.at(-1).push(b);
 }
 return {type:"Feature",properties:{key:"flight-path-"+index,phase,color:flightPhaseColor(phase),estimated},geometry:lines.length===1?{type:"LineString",coordinates:lines[0]}:{type:"MultiLineString",coordinates:lines}};
}
function onTrack(path,nm){
 if(path.rounded)return airTrackPosition(path,nm);
 const l=path.legs.find(x=>nm<=x.end+1e-8)||path.legs.at(-1);
 return interpolate(l.a,l.b,(nm-l.start)/l.nm);
}
const cache=new WeakMap();
export function recordedFlightPath(f){
 if(!f?.motionProfile)return emptyFlightPath;
 if(cache.has(f))return cache.get(f);
 const plan=flightMotionPlan(f);if(!plan)return emptyFlightPath;
 const groups=[];
 for(const s of plan.segments){
  const points=[];
  if(s.path){
   const path=s.path,start=s.d0,end=s.d1;
   points.push(onTrack(path,start));
   if(path.rounded){for(const p of path.nodes)if(p.nm>start&&p.nm<end)points.push(p);}
   else{for(const l of path.legs)if(l.end>start&&l.end<end)points.push(l.b);}
   points.push(onTrack(path,end));
  }else points.push(s.a,s.b);
  const dense=[];
  for(const p of points){const a=dense.at(-1);if(a){const n=Math.min(500,Math.ceil(distance(a,p)/15));for(let j=1;j<n;j++)dense.push(interpolate(a,p,j/n));}dense.push(p);}
  const last=groups.at(-1);
  if(last?.phase===s.phase)last.points.push(...dense.slice(1));else groups.push({phase:s.phase,points:dense});
 }
 const result={type:"FeatureCollection",features:groups.map((g,i)=>feature(g.phase,g.points,i)).filter(Boolean)};
 cache.set(f,result);return result;
}
// Sample each actual controller leg along its great circle. Terminal
// fly-by corners are an intent preview using shared rounded geometry,
// not a promise of future heading commands or actual flown positions.
function denseControllerPoints(points){
 const dense=[];
 for(const p of points||[]){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))continue;
  const a=dense.at(-1);
  if(a){const n=Math.min(500,Math.max(1,Math.ceil(distance(a,p)/15)));for(let j=1;j<n;j++)dense.push(interpolate(a,p,j/n));}
  dense.push(p);
 }
 return dense;
}
export function controllerFlightPath(intent,modelId){
 if(!intent)return emptyFlightPath;
 const features=[],terminal=new Set(["Approach","Downwind","Base","Final"]);
 for(let i=0;i<intent.length;){
  const g=intent[i];
  if(terminal.has(g.phase)&&g.points?.length===2){
   const group=[g];let j=i+1;
   while(j<intent.length&&terminal.has(intent[j].phase)&&intent[j].points?.length===2&&distance(group.at(-1).points[1],intent[j].points[0])<.001)group.push(intent[j++]);
   const points=[group[0].points[0],...group.map(x=>x.points[1])];
   if(group.length>1&&points.every((p,k)=>!k||distance(points[k-1],p)>.001)){
    const rounded=roundedAirTrackV4(points,modelId);
    if(rounded.marks.length===points.length){
     for(let k=0;k<group.length;k++){
      const lo=rounded.marks[k],hi=rounded.marks[k+1],segment=[airTrackPosition(rounded,lo),...rounded.nodes.filter(n=>n.nm>lo&&n.nm<hi),airTrackPosition(rounded,hi)];
      features.push(feature(group[k].phase,denseControllerPoints(segment),i+k,true));
     }
     i=j;continue;
    }
   }
  }
  features.push(feature(g.phase,denseControllerPoints(g.points),i,true));i++;
 }
 return {type:"FeatureCollection",features:features.filter(Boolean)};
}
export function selectedFlightPath(marker){
 return marker?.motionFlight?recordedFlightPath(marker.motionFlight):controllerFlightPath(marker?.flightIntent,marker?.modelId);
}
