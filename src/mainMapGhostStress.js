// Opt-in transient main-map stress overlay. The real airline remains untouched.
// Ghosts use the authoritative ground stepper; real ground markers are
// read-only moving obstacles. Legacy flights do NOT yield to ghosts.
import {getAircraft} from "./aircraft.js";
import {liveGroundPath,livePose,liveShape,liveSweep,liveStoppingShapes,liveShapesConflict,stepLiveGround,runwayBarriers,createGroundShapeIndex} from "./liveAircraftGround.js";
import {distance} from "./runwayPlanning.js";
import {towMotionSnapshot} from "./towMapMotion.js";
import {towTugHeading} from "./towTugPose.js";
export const MAIN_GHOST_MAX=100;
const MODELS=["crj-900","a320neo","a350-900","a380-800"],KT=.514444;
const finite=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
const point=n=>({lat:Number(n?.lat),lng:Number(n?.lon??n?.lng)});
export function createGhostStress(data,origin,count,at){
 if(!Number.isInteger(count)||count<1||count>MAIN_GHOST_MAX)throw Error("Choose 1–100 ghost aircraft");
 if(!finite(origin)||!data?.graph?.nodes||!Array.isArray(data.graph.edges))throw Error("Download the hub airport infrastructure first");
 const barriers=runwayBarriers(data,origin);
 if(!barriers.length)throw Error("Verified runway geometry required for ground stress test");
 const runwayIndex=createGroundShapeIndex(barriers.map(b=>b.shape));
 const edges=data.graph.edges.filter(e=>e.kind==="taxiway").map(e=>({...e,a:point(data.graph.nodes[e.from]),b:point(data.graph.nodes[e.to])})).filter(e=>finite(e.a)&&finite(e.b)&&["","no","0","false","yes","1","true","-1"].includes(String(e.oneway||"").toLowerCase())).map(e=>({...e,m:distance(e.a,e.b)*1852})).filter(e=>e.m>=90&&e.m<=3000).sort((a,b)=>b.m-a.m||Number(a.from)-Number(b.from)||Number(a.to)-Number(b.to)).slice(0,320);
 const paths=[];
 for(let i=0;i<edges.length;i++){
  const e=edges[i],reverse=String(e.oneway)==="-1",points=reverse?[e.b,e.a]:[e.a,e.b];
  const modelId=MODELS[i%MODELS.length],towAttached=i%4===0||i%4===2;
  try{
   const path=liveGroundPath(points,modelId,22.5,false);
   if(towAttached){path.kin={...path.kin,straightKt:Math.min(15,path.kin.straightKt)};path.parts=path.parts.map(r=>({...r,p:{...r.p,cap:Math.min(15*KT,r.p.cap)}}));}
   if(runwayIndex.conflicts(liveSweep(path,0,path.length,origin,false,towAttached)))continue;
   paths.push({path,modelId,towAttached});
  }catch{} // skip unusable mapped segments, never guess a connection
 }
 if(!paths.length)throw Error("No suitable runway-free mapped taxiway segments");
 return {origin,count,at:Math.floor(at/1000)*1000,paths,vehicles:[],serial:0,next:0,completed:0,yielded:0,steps:0,lastMs:0,maxMs:0,totalMs:0};
}
function obstacles(real,origin){
 return (real??[]).filter(a=>!a.ghost&&a.airborne!==true&&(a.airborne===false||a.parked)&&finite(a)&&Math.abs(a.lat-origin.lat)<.09&&Math.abs(a.lng-origin.lng)<.15&&Number.isFinite(a.heading)&&getAircraft(a.modelId)).map(a=>({id:a.id,modelId:a.modelId,pose:a,parked:!!a.parked,towAttached:!!a.groundTowActive||["Pushback","Coupling tug","Disconnecting tug"].includes(a.phase)}));
}
function refill(s,real,budget){
 const taken=[...real,...s.vehicles].flatMap(v=>liveStoppingShapes(v,s.origin)),index=createGroundShapeIndex(taken);
 // One rotating pass, bounded work per wall tick. A low count indicates
 // geometry/capacity limitations, not a silently granted overlapping spawn.
 const attempts=Math.min(budget,s.paths.length);
 for(let i=0;i<attempts&&s.vehicles.length<s.count;i++){
  const c=s.paths[s.next++%s.paths.length],{path,modelId,towAttached}=c,pose=livePose(path,0),box=liveShape(pose,modelId,s.origin,towAttached);
  if(index.conflicts([box])||s.vehicles.some(v=>liveShapesConflict([box],liveStoppingShapes(v,s.origin))))continue;
  const id=-(++s.serial);
  s.vehicles.push({id,modelId,towAttached,path,s:0,v:0,end:path.length,pose,priority:s.serial,spawnedAt:s.at});
 }
}
export function stepGhostStress(s,real=[],budget=24){
 const start=performance.now(),fixed=obstacles(real,s.origin),realIndex=createGroundShapeIndex(fixed.flatMap(v=>liveStoppingShapes(v,s.origin)));
 // The authoritative airline may have moved into a ghost's previous
 // stopping envelope. Yield by retiring ONLY that ghost; never move real
 // traffic or pretend the two-way dispatcher gave a clearance.
 const safe=s.vehicles.filter(v=>!realIndex.conflicts(liveStoppingShapes(v,s.origin)));
 s.yielded+=s.vehicles.length-safe.length;s.vehicles=safe;
 refill(s,fixed,budget);
 const result=s.vehicles.length?stepLiveGround([...s.vehicles,...fixed],s.origin):[];
 s.vehicles=result.filter(v=>v.id<0);
 const moving=s.vehicles.filter(v=>!v.complete);
 s.completed+=s.vehicles.length-moving.length;s.vehicles=moving;
 s.at+=1000;s.steps++;
 s.lastMs=performance.now()-start;s.totalMs+=s.lastMs;s.maxMs=Math.max(s.maxMs,s.lastMs);
 return s;
}
export function ghostStressMarkers(s){
 return s.vehicles.map(v=>{
  const a=getAircraft(v.modelId),number="GHOST-"+Math.abs(v.id),phase=v.towAttached?(v.v<.01&&v.blocker!=null?"Holding":"Under tow"):"Taxi-out";
  return {id:v.id,ghost:true,modelId:v.modelId,icao:a.icao,registration:number,number,route:"Ghost stress · "+(s.origin.icao||s.origin.ident||"Hub"),...v.pose,phase,parked:false,airborne:false,aglFt:0,altitudeFt:s.origin.elevationFt??0,groundTowActive:v.towAttached,towEngagement:1,...(v.towAttached?{towTugHeading:towTugHeading(v.path,v.s,v.modelId),towMotion:towMotionSnapshot({airportId:s.origin.id,aircraftId:v.id,requestedAt:v.spawnedAt,leg:0,s:v.s,v:v.v,plan:{paths:[v.path]}},s.at)}:{})};
 });
}
export function ghostStressReport(s,target=s.at){return {requested:s.count,active:s.vehicles.length,completed:s.completed,yielded:s.yielded,steps:s.steps,lagSeconds:Math.max(0,Math.floor((target-s.at)/1000)),lastMs:s.lastMs,maxMs:s.maxMs,meanMs:s.steps?s.totalMs/s.steps:0};}
