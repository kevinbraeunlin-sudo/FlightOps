// POE game calibration ONLY: not certified aircraft landing distances.
// Independent of the legacy landingBrakePlan used in production.
const KT=.514444,EPS=1e-8;
export const RUNWAY_CONDITIONS=Object.freeze(["Dry","Wet","Snow"]);
const SURFACE=Object.freeze({Dry:{normal:2.5,max:2.75,comfort:1.75,delay:1,jerk:1.1},Wet:{normal:1.95,max:2.15,comfort:1.45,delay:1.3,jerk:.85},Snow:{normal:1.6,max:1.8,comfort:1.2,delay:1.5,jerk:.7}});
export function landingBrakeProfile(modelId,condition=null){
 const known=RUNWAY_CONDITIONS.includes(condition),name=known?condition:condition==null?"Dry":"Wet",s=SURFACE[name];
 const family=/^a380|^747/.test(modelId)?"Heavy":/^a(33|35)|^7(67|77|87)/.test(modelId)?"Widebody":"Standard";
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
export function stoppingDistanceM(speedKt,profile){
 if(speedKt===0)return 0;
 return stoppingBrakePlan(speedKt,profile)?.distanceM??Infinity;
}
export function progressiveExitBrakePlan(distanceM,speedKt,exitKt,profile,mode="Normal",initialDecel=0,delay=profile.delay){
 if(!Number.isFinite(distanceM)||distanceM<=0||exitKt<=0)return null;
 const cap=mode==="Expedite"?profile.max:mode==="Comfort"?profile.comfort:profile.normal;
 if(initialDecel>cap+EPS&&mode==="Comfort")return null;
 const b=trajectory(speedKt,exitKt,profile,cap,initialDecel,delay);
 if(!b||b.distanceM>distanceM+EPS)return null;
 const coastM=Math.max(0,distanceM-b.distanceM),coastSeconds=coastM/(exitKt*KT);
 if(coastSeconds>EPS)b.segments.push({start:b.seconds,end:b.seconds+coastSeconds,x:b.distanceM,v:exitKt*KT,a:0,jerk:0});
 return {...b,mode,seconds:b.seconds+coastSeconds,coastSeconds,coastM,distanceM};
}
