import {buildFollowingTimeline,followingFrame,FOLLOW_DT,FOLLOW_ACCEL,FOLLOW_BRAKE} from "./followingTraffic.js";
import {createHoldingScenario,holdingFrame} from "./holdingTraffic.js";
import {groundOccupancy} from "./groundOccupancy.js";
// Fictional, isolated geometry. No live airline, saved state, real airport or game clock.
const M=6371000*Math.PI/180,airport={id:1,ident:"TEST"},coord=(x,y)=>({lat:y/M,lng:x/M});
export const LAB_DURATION=60;
export const LAB_SCENARIOS=Object.freeze([
 {id:"following",label:"Following traffic",description:"A faster aircraft approaches a slower aircraft on the same taxiway.",expected:"following"},
 {id:"opposing",label:"Opposing traffic",description:"Two aircraft approach each other on a shared taxiway.",expected:"opposing"},
 {id:"junction",label:"Crossing traffic",description:"Two aircraft approach the same mapped junction from different taxiways.",expected:"junction"},
 {id:"clear",label:"Clear traffic",description:"Parallel taxiways stay separated. No potential conflict expected.",expected:null},
 {id:"stress24",label:"Stress test · 24 aircraft",description:"Twelve independent pairs approach on parallel test taxiways.",expected:"following"},
 {id:"stress100",label:"Stress test · 100 aircraft",description:"Fifty independent pairs exercise the same detector without buying aircraft.",expected:"following"}
]);
const cache=new Map();
export function labScenario(id){
 if(cache.has(id))return cache.get(id);
 const spec=LAB_SCENARIOS.find(s=>s.id===id);if(!spec)throw Error("Unknown lab scenario");
 const nodes={},edges=[],lines=[],paths=[];let serial=0;
 const node=(x,y)=>{const n=++serial,p=coord(x,y);nodes[n]={lat:p.lat,lon:p.lng};return n;};
 const edge=(from,to)=>{const a=nodes[from],b=nodes[to],key=from<to?from+":"+to:to+":"+from;
  edges.push({from,to,kind:"taxiway"});lines.push({id:key,x1:a.lon*M,y1:a.lat*M,x2:b.lon*M,y2:b.lat*M});return key;};
 const add=(x,y,vx,vy,keys)=>paths.push({id:paths.length+1,x,y,vx,vy,keys});
 const lane=y=>edge(node(0,y),node(600,y));
 const pair=y=>{const k=lane(y);add(40,y,5,0,[k]);add(250,y,2,0,[k]);};
 if(id==="following")pair(0);
 if(id==="opposing"){const k=lane(0);add(100,0,6,0,[k]);add(500,0,-6,0,[k]);}
 if(id==="junction"){
  const w=node(0,0),j=node(300,0),e=node(600,0),n=node(300,300),s=node(300,-300);
  const x=[edge(w,j),edge(j,e)],y=[edge(n,j),edge(j,s)];
  add(100,0,6,0,x);add(300,200,0,-6,y);
 }
 if(id==="clear"){add(100,0,5,0,[lane(0)]);add(100,200,5,0,[lane(200)]);}
 if(id==="stress24"||id==="stress100")for(let i=0;i<(id==="stress24"?12:50);i++)pair(i*200);
 const yMin=Math.min(...lines.flatMap(l=>[l.y1,l.y2]))-70,yMax=Math.max(...lines.flatMap(l=>[l.y1,l.y2]))+70;
 const result={...spec,paths,lines,ground:{1:{graph:{nodes,edges}}},bounds:{x:-35,y:yMin,width:670,height:yMax-yMin}};
 cache.set(id,result);return result;
}
export function labMarkers(id,seconds){
 const scene=labScenario(id),t=Math.max(0,Math.min(LAB_DURATION,Number.isFinite(seconds)?seconds:0));
 return scene.paths.map(p=>({id:p.id,number:"T"+String(p.id).padStart(3,"0"),...coord(p.x+p.vx*t,p.y+p.vy*t),heading:(Math.atan2(p.vx,p.vy)*180/Math.PI+360)%360,phase:"Taxi-out",airborne:false,motionFlight:{origin:airport,groundDeparture:{taxiRoute:{edges:p.keys}}}}));
}
export function labSnapshot(id,seconds){
 const scene=labScenario(id),t=Math.max(0,Math.min(LAB_DURATION,Number.isFinite(seconds)?seconds:0)),markers=labMarkers(id,t);
 const traffic=groundOccupancy(markers,scene.ground,t*1000);
 return {...traffic,seconds:t,markers:markers.map(m=>({...m,x:m.lng*M,y:m.lat*M}))};
}
// Independent expected outcomes at fixed checkpoints, not self-derived assertions.
export function runLabChecks(){
 return LAB_SCENARIOS.map(s=>{
  const initial=labSnapshot(s.id,0),middle=labSnapshot(s.id,30),end=labSnapshot(s.id,60);
  const expected=s.id==="stress24"?12:s.id==="stress100"?50:s.expected?1:0;
  const count=middle.conflicts.filter(c=>c.kind===s.expected).length;
  return {id:s.id,label:s.label,aircraft:middle.aircraft.length,expected,detected:middle.conflicts.length,passed:initial.conflicts.length===0&&middle.conflicts.length===expected&&count===expected&&[initial,middle,end].every(x=>x.unlocated===0)&&(s.id!=="clear"||end.conflicts.length===0)};
 });
}

const controlledCache=new Map();
export function supportsFollowingControl(id){return ["following","stress24","stress100"].includes(id);}
export function labFollowingTimeline(id){
 if(!supportsFollowingControl(id))return null;
 if(!controlledCache.has(id)){
  // Representative lengths from the bundled A320neo / A350-900 profiles.
  // Lead aircraft accelerates late so braking and recovery can both be observed.
  const paths=labScenario(id).paths.map((p,i)=>({...p,lengthM:i%2===0?37.57:66.80,...(i%2===1?{recoveryAt:45,recoverySpeed:5}:{})}));
  controlledCache.set(id,buildFollowingTimeline(paths,LAB_DURATION));
 }
 return controlledCache.get(id);
}
export function labControlledSnapshot(id,seconds){
 const timeline=labFollowingTimeline(id);if(!timeline)return labSnapshot(id,seconds);
 const scene=labScenario(id),t=Math.max(0,Math.min(LAB_DURATION,Number.isFinite(seconds)?seconds:0)),states=followingFrame(timeline,t);
 const markers=states.map((p,i)=>({id:p.id,number:"T"+String(p.id).padStart(3,"0"),...coord(p.x,p.y),heading:90,phase:"Taxi-out",airborne:false,motionFlight:{origin:airport,groundDeparture:{taxiRoute:{edges:scene.paths[i].keys}}}}));
 const traffic=groundOccupancy(markers,scene.ground,t*1000),followers=states.filter(s=>s.leaderId!=null);
 return {...traffic,seconds:t,markers:markers.map((m,i)=>({...m,...states[i],groundSpeedKt:states[i].speedMps/.514444})),control:{regulated:followers.filter(f=>f.regulated).length,minGapM:Math.min(...followers.map(f=>f.gapM)),requiredGapM:Math.max(...followers.map(f=>f.requiredGapM)),maxLossM:Math.max(...followers.map(f=>f.lossM)),violations:followers.filter(f=>f.gapM+1e-6<f.requiredGapM).length}};
}
export function runFollowingChecks(){
 return ["following","stress24","stress100"].map(id=>{
  const timeline=labFollowingTimeline(id);let minMargin=Infinity,braked=false,recovered=false,continuous=true,unlocated=0;
  let previous=followingFrame(timeline,0),minSpeed=previous[0].speedMps;
  for(let step=1;step<=timeline.count;step++){
   const states=followingFrame(timeline,step*FOLLOW_DT);
   for(let i=0;i<states.length;i++){
    const s=states[i],p=previous[i],dv=s.speedMps-p.speedMps;
    if(s.gapM!=null)minMargin=Math.min(minMargin,s.gapM-s.requiredGapM);
    if(dv>FOLLOW_ACCEL*FOLLOW_DT+1e-7||dv< -FOLLOW_BRAKE*FOLLOW_DT-1e-7||s.x<p.x-1e-7||Math.abs(s.x-p.x-(s.speedMps+p.speedMps)*FOLLOW_DT/2)>1e-7)continuous=false;
   }
   minSpeed=Math.min(minSpeed,states[0].speedMps);if(minSpeed<4.5)braked=true;if(braked&&states[0].speedMps>minSpeed+.3)recovered=true;
   previous=states;
  }
  for(const t of [0,30,45,60])unlocated+=labControlledSnapshot(id,t).unlocated;
  return {id,label:labScenario(id).label,aircraft:timeline.n,minMarginM:minMargin,minSpeedMps:minSpeed,finalSpeedMps:previous[0].speedMps,braked,recovered,continuous,passed:minMargin>=-1e-6&&braked&&recovered&&continuous&&unlocated===0};
 });
}

const holdingCache=new Map();
export const supportsHoldingControl=id=>id==="junction"||id==="opposing";
export function labHoldingScenario(id){
 if(!supportsHoldingControl(id))return null;
 if(!holdingCache.has(id))holdingCache.set(id,createHoldingScenario(id,labScenario(id).paths));
 return holdingCache.get(id);
}
export function labHoldingSnapshot(id,seconds){
 const scene=labScenario(id),controlled=labHoldingScenario(id),frame=holdingFrame(controlled,seconds);
 const markers=frame.states.map((s,i)=>({...s,number:"T"+String(s.id).padStart(3,"0"),...coord(s.x,s.y),phase:"Taxi-out",airborne:false,motionFlight:{origin:airport,groundDeparture:{taxiRoute:{edges:scene.paths[i].keys}}}}));
 const traffic=groundOccupancy(markers,scene.ground,frame.at*1000);
 return {...traffic,seconds:frame.at,markers,holdingControl:{...frame,priority:controlled.priority}};
}
export function runHoldingChecks(){
 return ["junction","opposing"].map(id=>{
  const scenario=labHoldingScenario(id);let minMargin=Infinity,held=false,resumed=false,continuous=true,previous=holdingFrame(scenario,0);
  for(let k=1;k<=scenario.duration*10;k++){
   const next=holdingFrame(scenario,k/10);minMargin=Math.min(minMargin,next.gapM-next.requiredGapM);
   for(let i=0;i<next.states.length;i++){
    const s=next.states[i],p=previous.states[i],kin=scenario.tracks[i].kinetics,dv=s.speedMps-p.speedMps;
    if(dv>kin.acceleration*.1+1e-6||dv< -kin.deceleration*.1-1e-6||Math.hypot(s.x-p.x,s.y-p.y)>Math.max(s.speedMps,p.speedMps)*.1+1e-6)continuous=false;
    if(s.holding)held=true;if(s.status==="Resuming"&&s.speedMps>0)resumed=true;
   }
   previous=next;
  }
  const end=previous,unlocated=[0,scenario.duration/2,scenario.duration].some(t=>labHoldingSnapshot(id,t).unlocated!==0);
  const outcome=id==="junction"?resumed&&end.states.every(s=>s.status==="Cleared"):!resumed&&end.blocked;
  return {id,label:labScenario(id).label,minMarginM:minMargin,held,resumed,blocked:end.blocked,continuous,passed:minMargin>=-1e-6&&held&&continuous&&outcome&&!unlocated};
 });
}
