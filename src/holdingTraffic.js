// Simulation-only controlled straight approaches in the isolated lab.
// Exact constant-acceleration phases; no position snapping or invented detours.
import {taxiDynamics} from "./taxiDynamics.js";
const EPS=1e-8;
export function stopApproach(distanceM,speed,acceleration,deceleration){
 if(![distanceM,speed,acceleration,deceleration].every(Number.isFinite)||distanceM<=0||speed<=0||acceleration<=0||deceleration<=0||distanceM+EPS<speed*speed/(2*deceleration))throw Error("Infeasible holding approach");
 const coast=(distanceM-speed*speed/(2*deceleration))/speed,brake=speed/deceleration;
 return {coast:Math.max(0,coast),brake,duration:Math.max(0,coast)+brake,distanceM,speed,deceleration};
}
function approaching(p,t){
 if(t<=p.coast)return {position:p.speed*t,speed:p.speed};
 if(t>=p.duration)return {position:p.distanceM,speed:0};
 const u=t-p.coast;
 return {position:p.speed*p.coast+p.speed*u-p.deceleration*u*u/2,speed:Math.max(0,p.speed-p.deceleration*u)};
}
export function fromRest(distanceM,cap,acceleration,deceleration){
 if(![distanceM,cap,acceleration,deceleration].every(x=>Number.isFinite(x)&&x>0))throw Error("Invalid resume path");
 const peak=Math.min(cap,Math.sqrt(2*distanceM*acceleration*deceleration/(acceleration+deceleration))),up=peak/acceleration,down=peak/deceleration,upM=peak*up/2,downM=peak*down/2,coast=Math.max(0,(distanceM-upM-downM)/peak);
 return {distanceM,peak,up,down,upM,downM,coast,acceleration,deceleration,duration:up+coast+down};
}
function resumed(p,t){
 if(t<=0)return {position:0,speed:0};
 if(t>=p.duration)return {position:p.distanceM,speed:0};
 if(t<p.up)return {position:p.acceleration*t*t/2,speed:p.acceleration*t};
 if(t<p.up+p.coast)return {position:p.upM+p.peak*(t-p.up),speed:p.peak};
 const u=t-p.up-p.coast;
 return {position:p.distanceM-p.downM+p.peak*u-p.deceleration*u*u/2,speed:Math.max(0,p.peak-p.deceleration*u)};
}
export function createHoldingScenario(id,paths){
 if(!["junction","opposing"].includes(id)||paths.length!==2)throw Error("Unsupported holding geometry");
 const junction=id==="junction",modelIds=["a320neo","a350-900"],lengths=[37.57,66.80],requiredGapM=(lengths[0]+lengths[1])/2+25;
 // For this known fictional geometry, stop 100m from junction or
 // 50m from the mid-point of a single-lane opposing conflict.
 const zone=junction?100:50;
 const priority=junction?[...paths].sort((a,b)=>Math.hypot(a.x-300,a.y)/Math.hypot(a.vx,a.vy)-Math.hypot(b.x-300,b.y)/Math.hypot(b.vx,b.vy)||a.id-b.id)[0].id:null;
 const tracks=paths.map((p,i)=>{
  const k=taxiDynamics(modelIds[i],1),speed=Math.hypot(p.vx,p.vy),ux=p.vx/speed,uy=p.vy/speed;
  const toConflict=(300-p.x)*ux+(0-p.y)*uy;
  if(!Number.isFinite(toConflict)||toConflict<=zone||Math.abs((300-p.x)*uy-(0-p.y)*ux)>EPS)throw Error("Invalid controlled lab approach");
  const lead=junction&&p.id===priority;
  const stopDistance=lead?toConflict+220:toConflict-zone;
  return {p,modelId:modelIds[i],lengthM:lengths[i],ux,uy,speed,lead,kinetics:k,approach:stopApproach(stopDistance,speed,k.acceleration,k.deceleration),resume:junction&&!lead?fromRest(zone+220,speed,k.acceleration,k.deceleration):null,toConflict};
 });
 // A release event is derived from the priority aircraft actually clearing
 // the conflict zone, not from a fixed UI timer. Its planned motion is immutable.
 let releaseAt=null;
 if(junction){
  const leader=tracks.find(t=>t.lead),target=leader.toConflict+zone;
  if(leader.approach.distanceM<target)throw Error("Priority aircraft cannot clear junction");
  let lo=0,hi=leader.approach.duration;
  for(let i=0;i<48;i++){const m=(lo+hi)/2;if(approaching(leader.approach,m).position<target)lo=m;else hi=m;}
  releaseAt=hi;
  const follower=tracks.find(t=>!t.lead);if(releaseAt<follower.approach.duration)throw Error("Test scenario requires complete stop before release");
 }
 return {id,tracks,priority,releaseAt,requiredGapM,duration:junction?130:60};
}
export function holdingFrame(scene,seconds){
 const at=Math.max(0,Math.min(scene.duration,Number.isFinite(seconds)?seconds:0));
 const states=scene.tracks.map(t=>{
  const canResume=t.resume&&at>=scene.releaseAt;
  const a=canResume?resumed(t.resume,at-scene.releaseAt):approaching(t.approach,at);
  const position=(canResume?t.approach.distanceM:0)+a.position;
  const finished=t.lead?at>=t.approach.duration:!!canResume&&at>=scene.releaseAt+t.resume.duration;
  const holding=!t.lead&&!canResume&&at>=t.approach.duration;
  const status=finished?"Cleared":holding?(scene.id==="opposing"?"Blocked":"Holding"):canResume?"Resuming":!t.lead&&at>=t.approach.coast?"Braking":t.lead?"Priority":"Approaching";
  return {id:t.p.id,modelId:t.modelId,x:t.p.x+t.ux*position,y:t.p.y+t.uy*position,speedMps:a.speed,groundSpeedKt:a.speed/.514444,heading:(Math.atan2(t.ux,t.uy)*180/Math.PI+360)%360,status,holding,regulated:!t.lead&&!finished&&(holding||canResume||at>=t.approach.coast),waitSeconds:Math.max(0,Math.min(at,scene.releaseAt??at)-t.approach.duration)*(t.lead?0:1)};
 });
 const gapM=Math.hypot(states[0].x-states[1].x,states[0].y-states[1].y);
 return {at,states,gapM,requiredGapM:scene.requiredGapM,violations:Number(gapM+1e-6<scene.requiredGapM),holding:states.filter(s=>s.holding).length,releaseAt:scene.releaseAt,blocked:scene.id==="opposing"&&states.every(s=>s.holding)};
}
