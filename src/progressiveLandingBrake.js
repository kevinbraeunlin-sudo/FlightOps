// POE game calibration ONLY: not certified aircraft landing distances.
// Independent of the legacy landingBrakePlan used in production.
const KT=.514444,EPS=1e-8;
export const RUNWAY_CONDITIONS=Object.freeze(["Dry","Wet","Snow"]);
const SURFACE=Object.freeze({Dry:{normal:2.5,max:2.75,comfort:1.75,delay:1,jerk:1.1},Wet:{normal:1.95,max:2.15,comfort:1.45,delay:1.3,jerk:.85},Snow:{normal:1.6,max:1.8,comfort:1.2,delay:1.5,jerk:.7}});
export function landingBrakeProfile(modelId,condition=null){
 const known=RUNWAY_CONDITIONS.includes(condition),name=known?condition:condition==null?"Dry":"Wet",s=SURFACE[name];
 const family=/^a380|^747/.test(modelId)?"Heavy":/^a(30|310|33|34|35)|^7(67|77|87)/.test(modelId)?"Widebody":"Standard";
 const factor=family==="Heavy"?.90:family==="Widebody"?.95:1;
 return {version:1,condition:name,source:known?"Scenario selection":condition==null?"Default game Dry":"Unknown condition: conservative Wet fallback",family,normal:s.normal*factor,max:s.max*factor,comfort:s.comfort*factor,delay:s.delay,jerk:s.jerk};
}
// Exact integration of jerk-limited ramps, constant deceleration and coast.
// Preserve initial braking rate for a replan; never accelerate to catch an exit.
function trajectory(speedKt,targetKt,profile,cap,initialDecel=0,delay=profile.delay){
 const v0=speedKt*KT,v1=targetKt*KT,dv=v0-v1,j=profile.jerk,a0=initialDecel;
 if(![v0,v1,j,a0,cap,delay].every(Number.isFinite)||v1<0||dv<=EPS||j<=0||cap<=0||a0<0||a0>profile.max+EPS||delay<0||dv+EPS<a0*a0/(2*j))return null;
 const peak=Math.min(Math.max(a0,cap),Math.sqrt(j*dv+a0*a0/2));
 if(peak+EPS<a0||peak<=EPS)return null;
 const up=Math.max(0,(peak-a0)/j),down=peak/j,flat=Math.max(0,(dv-(peak*peak-a0*a0)/(2*j)-peak*peak/(2*j))/peak);
 let t=0,x=0,v=v0,a=a0;const segments=[];
 const add=(seconds,jerk)=>{
  if(seconds<=EPS)return;
  segments.push({start:t,end:t+seconds,x,v,a,jerk});
  x+=v*seconds-a*seconds*seconds/2-jerk*seconds**3/6;
  v-=a*seconds+jerk*seconds*seconds/2;a+=jerk*seconds;t+=seconds;
 };
 if(a0<=EPS)add(delay,0);
 add(up,j);add(flat,0);add(down,-j);
 return {version:1,profile:{...profile},segments,seconds:t,brakeSeconds:t,brakeM:x,coastSeconds:0,coastM:0,distanceM:x,initialSpeedKt:speedKt,targetKt,peakDecel:peak,deceleration:peak,initialDecel:a0};
}
export function progressiveBrakeAt(plan,seconds){
 if(!plan?.segments?.length)throw Error("Invalid progressive braking trajectory");
 const t=Math.max(0,Math.min(seconds,plan.seconds)),s=plan.segments.find(q=>t<q.end)??plan.segments.at(-1),dt=t-s.start;
 const distanceM=s.x+s.v*dt-s.a*dt*dt/2-s.jerk*dt**3/6;
 return {distanceM:Math.max(0,Math.min(plan.distanceM,distanceM)),speedKt:Math.max(plan.targetKt,(s.v-s.a*dt-s.jerk*dt*dt/2)/KT),deceleration:Math.max(0,s.a+s.jerk*dt)};
}
export function stoppingBrakePlan(speedKt,profile,initialDecel=0,delay=profile.delay){
 return trajectory(speedKt,0,profile,profile.max,initialDecel,delay);
}
export function normalStoppingBrakePlan(speedKt,profile){
 return trajectory(speedKt,0,profile,profile.normal);
}
export function stoppingDistanceM(speedKt,profile){
 if(speedKt===0)return 0;
 return stoppingBrakePlan(speedKt,profile)?.distanceM??Infinity;
}
export function progressiveExitBrakePlan(distanceM,speedKt,exitKt,profile,mode="Normal",initialDecel=0,delay=profile.delay){
 if(!Number.isFinite(distanceM)||distanceM<=0||exitKt<=0)return null;
 const cap=mode==="Expedite"?profile.max:mode==="Comfort"?profile.comfort:profile.normal;
 if(initialDecel>cap+EPS&&mode==="Comfort")return null;
 // Select the peak deceleration that reaches the exit speed at the
 // target point, not at the earliest possible point. The mode specifies
 // a ceiling, not a mandatory braking rate. Never add low-speed coast.
 const maximum=trajectory(speedKt,exitKt,profile,cap,initialDecel,delay);
 if(!maximum||maximum.distanceM>distanceM+EPS)return null;
 const fit=(m,v,a,d,high)=>{
  let lo=Math.max(a,1e-6),hi=Math.max(a,high),best=trajectory(v,exitKt,profile,hi,a,d);
  if(!best||best.distanceM>m+EPS)return null;
  const longest=trajectory(v,exitKt,profile,lo,a,d);
  if(!longest||longest.distanceM<m-EPS)return null;
  for(let i=0;i<48;i++){
   const mid=(lo+hi)/2,q=trajectory(v,exitKt,profile,mid,a,d);
   if(!q||q.distanceM>m)lo=mid;else{hi=mid;best=q;}
  }
  return Math.abs(best.distanceM-m)<=1e-5?best:null;
 };
 let b=fit(distanceM,speedKt,initialDecel,delay,cap);
 if(!b&&initialDecel>EPS){
  // A replan can arrive with more braking already applied than the new
  // distance requires. Release it smoothly, then solve the remaining
  // distance without accelerating or coasting at the target speed.
  const t=initialDecel/profile.jerk,v=speedKt*KT,a=initialDecel,j=profile.jerk;
  const x=v*t-a*t*t/2+j*t**3/6,after=v-a*t+j*t*t/2;
  if(after>exitKt*KT+EPS&&distanceM>x){
   const rest=fit(distanceM-x,after/KT,0,0,cap);
   if(rest){
    const segments=[{start:0,end:t,x:0,v,a,jerk:-j},...rest.segments.map(q=>({...q,start:q.start+t,end:q.end+t,x:q.x+x}))];
    b={...rest,segments,seconds:rest.seconds+t,brakeSeconds:rest.seconds+t,brakeM:rest.brakeM+x,distanceM:rest.distanceM+x,initialSpeedKt:speedKt,initialDecel,peakDecel:Math.max(initialDecel,rest.peakDecel),deceleration:Math.max(initialDecel,rest.peakDecel)};
   }
  }
 }
 return b?{...b,mode,distanceM,coastSeconds:0,coastM:0}:null;
}
