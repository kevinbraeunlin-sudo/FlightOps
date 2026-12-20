// POE-06 Center II: deterministic approximate straight-track conflict forecasts.
// Game parameters only: not real-world ATC, no guaranteed separation.
import {bearing,distance} from "./runwayPlanning.js";
import {performanceProfile,pinnedPerformanceVersion,casToTas,tasToCas,targetTas,isa} from "./flightPerformance.js";
import {CENTER_DESCENT_FPM,CENTER_APPROACH_RADIUS_NM,centerCommandTarget} from "./progressiveCenter.js";
export const CENTER_HORIZONTAL_NM=5,CENTER_VERTICAL_FT=1000,CENTER_LOOKAHEAD_S=120,CENTER_CONTROL_INTERVAL_MS=5000;
const RAD=Math.PI/180,MIN_ORDER_MS=20000;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const valid=a=>a.pose?.airborne===true&&[a.pose.lat,a.pose.lng,a.pose.heading,a.pose.groundSpeedKt,a.pose.altitudeFt].every(Number.isFinite)&&a.pose.groundSpeedKt>0;
const order=(a,b)=>a.offAt-b.offAt||a.id-b.id;
const same=(a,b)=>(a?.levelFt??null)===(b?.levelFt??null)&&(a?.speedIasKt??null)===(b?.speedIasKt??null);
function intent(a,cmd){
 const p=a.pose,profile=performanceProfile(a.modelId,pinnedPerformanceVersion(a.center)),c=a.center;
 if(a.fixed||!profile||!c)return {speed:p.groundSpeedKt,vertical:a.verticalRateFpm||0,target:(a.verticalRateFpm||0)>0?(a.targetAltitudeFt??Infinity):(a.targetAltitudeFt??-Infinity)};
 const tod=c.todNm??(CENTER_APPROACH_RADIUS_NM+Math.max(0,c.cruiseFt-c.approachAltitudeFt)/CENTER_DESCENT_FPM*Math.max(p.groundSpeedKt,profile.cruiseMach*isa(c.cruiseFt).soundKt)/60+5);
 const descent=c.stage==="Descent"||c.remainingNm<=tod;
 const target=centerCommandTarget(c,p,descent?"Descent":"Cruise",cmd,profile);
 const vertical=target>p.altitudeFt&&!descent?profile.climbFpm*(1-.52*clamp(p.altitudeFt/40000,0,1)):target<p.altitudeFt?-CENTER_DESCENT_FPM:0;
 const stage=descent?"Descent":vertical>0?"Climb":"Cruise";
 let speed=stage==="Cruise"?profile.cruiseMach*isa(p.altitudeFt).soundKt:targetTas(profile,stage,p.altitudeFt,c.destinationFieldFt);
 if(p.altitudeFt<=10000||descent&&c.remainingNm<=CENTER_APPROACH_RADIUS_NM+12)speed=Math.min(speed,casToTas(250,p.altitudeFt));
 if(Number.isFinite(cmd?.speedIasKt))speed=Math.min(speed,casToTas(Math.max(210,cmd.speedIasKt),p.altitudeFt));
 return {speed,vertical,target};
}
function atTime(a,i,t){
 const p=a.pose,dv=i.speed-p.groundSpeedKt,sign=Math.sign(dv),ramp=Math.min(t,Math.abs(dv)/1.5);
 const nm=(p.groundSpeedKt*t+sign*.75*ramp*ramp+dv*(t-ramp))/3600;
 const raw=p.altitudeFt+i.vertical*t/60;
 const z=i.vertical>0?Math.min(raw,i.target):i.vertical<0?Math.max(raw,i.target):p.altitudeFt;
 return {x:nm*Math.sin(p.heading*RAD),y:nm*Math.cos(p.heading*RAD),z};
}
export function centerConflict(a,b,ac=null,bc=null){
 const d=distance(a.pose,b.pose),ai=intent(a,ac),bi=intent(b,bc);
 if(d>CENTER_HORIZONTAL_NM+(Math.max(a.pose.groundSpeedKt,ai.speed)+Math.max(b.pose.groundSpeedKt,bi.speed))*CENTER_LOOKAHEAD_S/3600)return null;
 const theta=bearing(a.pose,b.pose)*RAD,x=d*Math.sin(theta),y=d*Math.cos(theta);
 let first=null,samples=0,minHorizontalNm=Infinity;
 for(let t=0;t<=CENTER_LOOKAHEAD_S;t+=5){
  const u=atTime(a,ai,t),v=atTime(b,bi,t),h=Math.hypot(x+v.x-u.x,y+v.y-u.y),z=Math.abs(v.z-u.z);
  if(h<CENTER_HORIZONTAL_NM&&z<CENTER_VERTICAL_FT){first??=t;samples++;minHorizontalNm=Math.min(minHorizontalNm,h);}
 }
 return first===null?null:{otherId:b.id,firstSeconds:first,samples,minHorizontalNm,actual:first===0};
}
function assess(a,cmd,leaders){
 const conflicts=leaders.flatMap(b=>{const c=centerConflict(a,b,cmd,b.command);return c?[c]:[];});
 return {conflicts,score:conflicts.reduce((n,c)=>n+c.samples,0)};
}
function options(a){
 const c=a.center,p=a.pose,profile=performanceProfile(a.modelId,pinnedPerformanceVersion(a.center)),out=[null];
 if(!profile||!c)return out;
 const ias=tasToCas(p.groundSpeedKt,p.altitudeFt);
 const caps=[250,230,210].filter(v=>v<ias-5&&v>=(p.altitudeFt>=18000?230:210));
 for(const speedIasKt of caps)out.push({speedIasKt});
 // No vertical clearance that could interrupt a latched/near TOD descent.
 const intentNormal=intent(a,null);
 if(c.stage!=="Descent"&&intentNormal.target===c.cruiseFt&&c.remainingNm>(c.todNm??0)+20){
  const floor=Math.max(10000,c.approachAltitudeFt);
  const levels=[Math.round(p.altitudeFt),c.cruiseFt-2000,c.cruiseFt+2000].filter(h=>h>=floor&&h<=profile.ceilingFt&&Math.abs(h-p.altitudeFt)<=2000&&h!==c.cruiseFt);
  for(const levelFt of new Set(levels)){
   out.push({levelFt});
   for(const speedIasKt of caps)out.push({levelFt,speedIasKt});
  }
 }
 return out;
}
function stillAllowed(a,cmd){
 if(!cmd)return false;
 const c=a.center,p=a.pose,profile=performanceProfile(a.modelId,pinnedPerformanceVersion(a.center));
 if(cmd.levelFt!=null&&(c.stage==="Descent"||intent(a,null).target!==c.cruiseFt||c.remainingNm<=(c.todNm??0)+20||cmd.levelFt<Math.max(10000,c.approachAltitudeFt)||cmd.levelFt>profile.ceilingFt))return false;
 return true;
}
export function coordinateCenters(traffic,at){
 const fixed=traffic.filter(a=>a.fixed&&valid(a)).sort(order).map(a=>({...a,command:null}));
 const leaders=[...fixed],results=[];
 for(const a of traffic.filter(a=>!a.fixed&&valid(a)).sort(order)){
  const old=stillAllowed(a,a.command)?a.command:null;
  let chosen=null,best=assess(a,null,leaders);
  if(best.score>0){
   for(const cmd of options(a).slice(1)){const v=assess(a,cmd,leaders);if(v.score<best.score){chosen=cmd;best=v;}}
  }
  if(old){const v=assess(a,old,leaders);if(v.score<best.score||at-old.issuedAt<MIN_ORDER_MS&&v.score<=best.score){chosen=old;best=v;}}
  const command=chosen?{...chosen,issuedAt:old&&same(chosen,old)?old.issuedAt:at}:null;
  const result={id:a.id,evaluatedAt:at,command,conflicts:best.conflicts,unresolved:best.conflicts.length>0,actual:best.conflicts.some(c=>c.actual),advisory:command?(command.levelFt!=null&&command.speedIasKt!=null?"Level and speed":command.levelFt!=null?"Altitude clearance":"Speed restriction"):best.conflicts.length?"Unresolved prediction":"Clear of predicted conflicts"};
  results.push(result);leaders.push({...a,command});
 }
 // Pair diagnostics appear on both aircraft, even when only the lower-priority one is commanded.
 const byId=new Map(results.map(x=>[x.id,x]));
 for(const result of results)for(const conflict of [...result.conflicts]){
  const other=byId.get(conflict.otherId);
  if(other&&!other.conflicts.some(c=>c.otherId===result.id)){other.conflicts.push({...conflict,otherId:result.id});other.unresolved=true;other.actual||=conflict.actual;if(!other.command)other.advisory="Unresolved prediction";}
 }
 return results;
}
