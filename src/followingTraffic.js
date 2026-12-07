// Experimental simulation-only longitudinal control on a known shared straight lane.
// Units metres and seconds. Game calibration, not real aircraft separation minima.
export const FOLLOW_DT=.1, FOLLOW_ACCEL=.45, FOLLOW_BRAKE=.65, FOLLOW_BUFFER=25, FOLLOW_HEADWAY=2;
export const followingGap=(a,b)=>(a.lengthM+b.lengthM)/2+FOLLOW_BUFFER;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function followingSpeed(follower,leader,leaderNext,freeSpeed,dt=FOLLOW_DT){
 const lo=Math.max(0,follower.speed-FOLLOW_BRAKE*dt),hi=follower.speed+FOLLOW_ACCEL*dt;
 if(!leader)return clamp(freeSpeed,lo,hi);
 const minGap=followingGap(follower,leader),gap=leader.position-follower.position;
 // Time headway and relative speed close the gap gradually rather than snapping
 // the follower to the lead speed or position.
 const desired=Math.max(0,Math.min(freeSpeed,leader.speed+.25*(gap-minGap-FOLLOW_HEADWAY*follower.speed)));
 // Enforce a conservative next-step stopping envelope. Both vehicles can
 // brake at FOLLOW_BRAKE. No position clamping or instantaneous speed change.
 const available=leaderNext.position-follower.position-minGap-follower.speed*dt/2;
 const b=FOLLOW_BRAKE*dt,disc=b*b+4*(leaderNext.speed**2+2*FOLLOW_BRAKE*available);
 const stoppingCap=disc>=0?(-b+Math.sqrt(disc))/2:0;
 const spaceCap=2*available/dt;
 const cap=Math.min(hi,stoppingCap,spaceCap);
 if(cap<lo-1e-7)throw Error("Infeasible following separation; scenario starts outside braking envelope");
 return clamp(desired,lo,Math.max(lo,cap));
}
export function buildFollowingTimeline(paths,duration){
 const count=Math.round(duration/FOLLOW_DT),n=paths.length;
 if(!Number.isFinite(duration)||duration<0||duration>300||Math.abs(count*FOLLOW_DT-duration)>1e-7)throw Error("Invalid following duration");
 const rows=paths.map(p=>{
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.vx)||p.vx<=0||p.vy!==0||p.keys?.length!==1||!Number.isFinite(p.lengthM)||p.lengthM<=0)throw Error("Following requires a straight same-direction mapped lane");
  return {id:p.id,lengthM:p.lengthM,lane:p.keys[0],position:p.x,speed:p.vx,free:p.vx,unrestrictedPosition:p.x,unrestrictedSpeed:p.vx,recoveryAt:p.recoveryAt??Infinity,recoverySpeed:p.recoverySpeed??p.vx};
 });
 const lanes=new Map();for(let i=0;i<n;i++){const lane=rows[i].lane;if(!lanes.has(lane))lanes.set(lane,[]);lanes.get(lane).push(i);}
 for(const lane of lanes.values())lane.sort((a,b)=>rows[b].position-rows[a].position||rows[a].id-rows[b].id);
 const pos=new Float64Array((count+1)*n),speed=new Float64Array(pos.length),freePos=new Float64Array(pos.length),freeSpeed=new Float64Array(pos.length),lead=new Int32Array(n).fill(-1);
 for(const lane of lanes.values())for(let j=1;j<lane.length;j++){
  const i=lane[j],k=lane[j-1];lead[i]=k;
  const f=rows[i],l=rows[k],need=followingGap(f,l)+Math.max(0,(f.speed**2-l.speed**2)/(2*FOLLOW_BRAKE));
  if(l.position-f.position<need-1e-7)throw Error("Initial following separation invalid");
 }
 function store(step){for(let i=0;i<n;i++){const k=step*n+i,p=rows[i];pos[k]=p.position;speed[k]=p.speed;freePos[k]=p.unrestrictedPosition;freeSpeed[k]=p.unrestrictedSpeed;}}
 store(0);
 for(let step=1;step<=count;step++){
  const at=(step-1)*FOLLOW_DT;
  for(const lane of lanes.values()){
   let oldLeader=null,newLeader=null;
   for(const i of lane){
    const p=rows[i],old={position:p.position,speed:p.speed,lengthM:p.lengthM},target=at+1e-8>=p.recoveryAt?p.recoverySpeed:p.free;
    const next=followingSpeed(p,oldLeader,newLeader,target);
    const independent=followingSpeed({speed:p.unrestrictedSpeed},null,null,target);
    p.position+=(p.speed+next)*FOLLOW_DT/2;p.speed=next;
    p.unrestrictedPosition+=(p.unrestrictedSpeed+independent)*FOLLOW_DT/2;p.unrestrictedSpeed=independent;
    oldLeader=old;newLeader={position:p.position,speed:p.speed};
   }
  }
  store(step);
 }
 return {paths,duration,count,n,pos,speed,freePos,freeSpeed,lead};
}
export function followingFrame(timeline,seconds){
 const {paths,duration,count,n,pos,speed,freePos,freeSpeed,lead}=timeline;
 const t=clamp(Number.isFinite(seconds)?seconds:0,0,duration),step=Math.min(count,Math.floor(t/FOLLOW_DT+1e-9)),dt=Math.max(0,t-step*FOLLOW_DT);
 function sample(i,positions,velocities){
  const k=step*n+i,v=velocities[k],a=step<count?(velocities[k+n]-v)/FOLLOW_DT:0;
  return {position:positions[k]+v*dt+a*dt*dt/2,speed:v+a*dt};
 }
 const states=paths.map((p,i)=>{const a=sample(i,pos,speed),free=sample(i,freePos,freeSpeed);return {id:p.id,x:a.position,y:p.y,speedMps:a.speed,freeSpeedMps:free.speed,lossM:Math.max(0,free.position-a.position),regulated:a.speed<free.speed-.05,leaderId:lead[i]<0?null:paths[lead[i]].id,gapM:null,requiredGapM:null};});
 for(let i=0;i<n;i++)if(lead[i]>=0){const j=lead[i];states[i].gapM=states[j].x-states[i].x;states[i].requiredGapM=followingGap(paths[i],paths[j]);}
 return states;
}
