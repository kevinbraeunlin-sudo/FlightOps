import {countPerformance} from "./performanceDiagnostics.js";
import {holdEntries,normalizeHold} from "./groundHolds.js";
// Version 2: rounded centerline junctions, simulated not surveyed turn radii.
import {taxiDynamics} from "./taxiDynamics.js";
import {groundCurveSpeed,groundSpeedProfile} from "./groundSpeedProfiles.js";
import {bearing,distance,interpolate} from "./runwayPlanning.js";
const KT=.514444,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const norm=h=>(h%360+360)%360,delta=(a,b)=>(b-a+540)%360-180;
const metres=(a,b)=>distance(a,b)*1852,heading=(a,b)=>bearing(a,b);
const lerpHeading=(a,b,u)=>norm(a+delta(a,b)*u);
const curvePoint=(a,c,b,t)=>interpolate(interpolate(a,c,t),interpolate(c,b,t),t);
function primitive(a,b,phase,cap,control=null){
 const h0=heading(a,control||b),h1=heading(control||a,b),samples=[{u:0,m:0}];let length=0,prev=a;
 if(control){for(let i=1;i<=24;i++){const u=i/24,p=curvePoint(a,control,b,u);length+=metres(prev,p);samples.push({u,m:length});prev=p;}}
 else length=metres(a,b);
 return {a,b,control,h0,h1,samples,length,phase,cap:cap*KT};
}
export function groundPrimitivePosition(p,m){
 const d=clamp(m,0,p.length);
 if(!p.control){const u=d/p.length;return {...interpolate(p.a,p.b,u),heading:p.h0};}
 const i=Math.max(1,p.samples.findIndex(s=>s.m>=d)),lo=p.samples[i-1],hi=p.samples[i];
 const u=clamp(lo.u+(hi.u-lo.u)*(d-lo.m)/Math.max(1e-8,hi.m-lo.m),0,1);
 const pos=curvePoint(p.a,p.control,p.b,u);
 const h=u<1e-6?p.h0:u>1-1e-6?p.h1:heading(curvePoint(p.a,p.control,p.b,Math.max(0,u-.0001)),curvePoint(p.a,p.control,p.b,Math.min(1,u+.0001)));
 return {...pos,heading:h};
}
export function buildSmoothGroundPlan(points,speedKt,modelId=null,arrival=false,departureMode=null,arrivalVersion=1,dynamicsVersion=0,hold=null,liveOnly=false,rapidExit=false,trimRunwayLead=false){
 // Explicit tug pushback retains its existing calibration.
 const dynamics=taxiDynamics(modelId,departureMode==="reverse"?0:dynamicsVersion),ACC=dynamics.acceleration,DEC=dynamics.deceleration;
 if(modelId!==null&&!groundSpeedProfile(modelId))throw Error("Unknown ground speed profile");
 if(!Array.isArray(points)||points.length<(departureMode?2:3)||points.length>(liveOnly?20001:2001)||points.some(p=>!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>90||Math.abs(p.lng)>180)||!Number.isFinite(speedKt)||speedKt<20||speedKt>(rapidExit?35:25))throw Error("Invalid smooth ground path");
 const straightKt=rapidExit&&arrival?speedKt:Math.min(speedKt,dynamics.straightKt),exitKt=rapidExit?speedKt:30;
 const lens=points.slice(1).map((b,i)=>metres(points[i],b));
 if(lens.some(m=>m<.05||!Number.isFinite(m)||!liveOnly&&m>10000)||!liveOnly&&lens.reduce((a,b)=>a+b,0)>50000||lens[0]<1)throw Error("Invalid ground geometry");
 const parts=[];let cursor=points[0];
 const add=(a,b,phase,cap,c=null)=>{if(metres(a,b)>.015)parts.push(primitive(a,b,phase,departureMode==="reverse"?Math.min(4,cap):cap,c));};
 // Approximate tug movement remains on the first mapped edge. Explicit group-specific pushback follows later.
 if(!arrival&&!departureMode){const pushEnd=interpolate(points[0],points[1],Math.min(30,lens[0]*.25)/lens[0]);add(cursor,pushEnd,"Pushback",4);cursor=pushEnd;}
 const reverse=departureMode==="reverse",taxiPhase=reverse?"Pushback":arrival?"Taxi-in":"Taxi-out";
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],b=points[i],c=points[i+1],angle=Math.abs(delta(heading(a,b),heading(b,c))),last=i===points.length-2;
  if(angle>135){countPerformance("reversal-"+departureMode+"-"+Math.round(angle)+"deg-at-"+b.lat.toFixed(7)+","+b.lng.toFixed(7));throw Error("Ground route requires a reversal");}
  if(angle<.5){add(cursor,b,taxiPhase,arrival&&i===1&&arrivalVersion>=2?exitKt:straightKt);cursor=b;continue;}
  const rapid=rapidExit&&arrival&&i===1&&angle<=45;
  const cut=Math.min(rapid?120:last?35:25,lens[i-1]*(rapid ? .65 : .35),lens[i]*(rapid ? .65 : .35)),enter=interpolate(b,a,cut/lens[i-1]),exit=interpolate(b,c,cut/lens[i]);
  add(cursor,enter,taxiPhase,arrival&&i===1?(arrivalVersion>=2?exitKt:20):straightKt);
  const rad=angle*Math.PI/180,approxRadius=cut/Math.max(.05,Math.tan(rad/2));
  // Minimum radius of the equal-tangent quadratic at its midpoint.
  const radiusM=cut*Math.cos(rad/2)**2/Math.max(1e-6,Math.sin(rad/2));
  const rapidCurve=rapidExit&&arrival&&angle<=45;
  const curveCap=modelId===null?Math.min(speedKt,angle<15?speedKt:angle<45?15:angle<90?10:5,Math.sqrt(Math.max(.1,approxRadius)*.7)/KT):Math.min(rapidCurve?exitKt:Math.min(straightKt,25),groundCurveSpeed(modelId,angle,radiusM,rapidCurve?exitKt:Math.min(25,speedKt)));
  add(enter,exit,reverse?"Pushback":arrival?"Taxi-in":last?"Line-up":"Taxi-out",curveCap,b);cursor=exit;
 }
 add(cursor,points.at(-1),reverse?"Pushback":arrival?"Taxi-in":"Line-up",arrival?(rapidExit?straightKt:5):8);
 // Index the unsplit primitives so prospective hold selection uses the actual delayed timeline.
 parts.forEach((p,i)=>{p.sourcePartIndex=i;});
 // Live towing consumes geometry and enforces speed/stops incrementally;
 // it does not need or obey the scheduled taxi timeline duration limit.
 if(liveOnly){if(!parts.length)throw Error("Empty ground geometry");return {parts};}
 const stops=new Map();
 if(hold){
  if(arrival||departureMode!=="forward")throw Error("Invalid ground hold mode");
  const rows=holdEntries(normalizeHold(hold));
  // Stable part indices refer to the unmodified path, never shifted split parts.
  for(const h of rows){const p=parts[h.partIndex];if(!p||p.control||p.phase!=="Taxi-out"||p.length<8)throw Error("Invalid runway hold segment");}
  const split=[];
  for(let i=0;i<parts.length;i++){
   const p=parts[i],hs=rows.filter(h=>h.partIndex===i);
   if(!hs.length){split.push(p);continue;}
   let from=p.a;
   for(const h of hs){const mid=interpolate(p.a,p.b,h.fraction);split.push({...primitive(from,mid,p.phase,p.cap/KT),sourcePartIndex:i});stops.set(split.length,h);from=mid;}
   split.push({...primitive(from,p.b,p.phase,p.cap/KT),sourcePartIndex:i});
  }
  parts.splice(0,parts.length,...split);
 }
 const v=Array(parts.length+1).fill(0);
 if(arrival)v[0]=Math.min((arrivalVersion>=2?exitKt:12)*KT,parts[0].cap);
 for(let i=1;i<parts.length;i++)v[i]=parts[i-1].phase==="Pushback"&&!reverse?0:Math.min(parts[i-1].cap,parts[i].cap);
 for(const i of stops.keys())v[i]=0;
 for(let i=0;i<parts.length;i++)v[i+1]=Math.min(v[i+1],Math.sqrt(v[i]**2+2*ACC*parts[i].length));
 for(let i=parts.length-1;i>=0;i--)v[i]=Math.min(v[i],Math.sqrt(v[i+1]**2+2*DEC*parts[i].length));
 // Runway exit planner only: preserve the verified rounded turn, but
 // extend the runway braking segment up to the point needed to reach
 // the curve's lower speed. Remove the unnecessary constant-speed lead.
 if(trimRunwayLead&&arrival&&parts[0]&&!parts[0].control&&parts[1]?.control===points[1]){
  const lead=parts[0],need=Math.max(0,(v[0]**2-v[1]**2)/(2*DEC)),keep=Math.max(1,need+1);
  if(lead.length>keep+1)parts[0]={...primitive(interpolate(lead.a,lead.b,1-keep/lead.length),lead.b,lead.phase,lead.cap/KT),sourcePartIndex:lead.sourcePartIndex};
 }
 let elapsed=0;const segments=[];
 const step=(p,from,to,v0,v1,seconds,pivot=false)=>{if(seconds<=1e-8)return;segments.push({p,from,to,v0,v1,start:elapsed,end:elapsed+seconds,seconds,phase:p.phase,pivot});elapsed+=seconds;};
 for(let i=0;i<parts.length;i++){
  const p=parts[i],start=v[i],end=v[i+1],peak=Math.min(p.cap,Math.sqrt((2*p.length*ACC*DEC+DEC*start**2+ACC*end**2)/(ACC+DEC)));
  const up=Math.max(0,(peak**2-start**2)/(2*ACC)),down=Math.max(0,(peak**2-end**2)/(2*DEC)),cruise=Math.max(0,p.length-up-down);
  step(p,0,up,start,peak,(peak-start)/ACC);step(p,up,up+cruise,peak,peak,cruise/Math.max(.001,peak));step(p,up+cruise,p.length,peak,end,(peak-end)/DEC);
  if(p.phase==="Pushback"&&!reverse)step(p,p.length,p.length,0,0,12,true);
  if(stops.has(i+1)){const h=stops.get(i+1),seconds=h.waitMs/1000;segments.push({p,from:p.length,to:p.length,v0:0,v1:0,start:elapsed,end:elapsed+seconds,seconds,phase:"Hold short",pivot:false,holdPartIndex:h.partIndex,holdFraction:h.fraction,holdKind:h.kind});elapsed+=seconds;}
 }
 const durationMs=Math.round(elapsed*1000);if(durationMs<1000||durationMs>45*60000)throw Error("Ground time outside supported range");
 return {segments,durationMs,distanceM:parts.reduce((s,p)=>s+p.length,0),...(arrival?{entrySpeedKt:v[0]/KT}:{})};
}
export function smoothGroundPosition(plan,ms){
 const t=clamp(ms/1000,0,plan.durationMs/1000),s=plan.segments.find(s=>t<s.end)||plan.segments.at(-1),u=clamp((t-s.start)/s.seconds,0,1);
 const v=s.v0+(s.v1-s.v0)*u,mean=(s.v0+s.v1)/2,f=mean>0?(s.v0*u+(s.v1-s.v0)*u*u/2)/mean:u,pos=groundPrimitivePosition(s.p,s.from+(s.to-s.from)*f);
 const h=s.p.phase==="Pushback"?(s.pivot?lerpHeading(norm(pos.heading+180),pos.heading,u):norm(pos.heading+180)):pos.heading;
 return {...pos,heading:h,phase:s.phase,groundSpeedKt:v/KT};
}

 // Round only the seam between already verified forward paths. Existing
 // primitives before and after the seam retain their exact geometry.
 export function joinGroundPrimitives(last,first,modelId){
  if(last.control||first.control||metres(last.b,first.a)>.01)return null;
  const angle=Math.abs(delta(last.h1,first.h0));
  if(angle<.5)return {parts:[last,first],prefixKeep:last.length};
  if(angle>105)return null;
  const cut=Math.min(25,last.length*.35,first.length*.35);
  if(cut<.05)return null;
  const b=last.b,enter=interpolate(b,last.a,cut/last.length),exit=interpolate(first.a,first.b,cut/first.length);
  const rad=angle*Math.PI/180,radiusM=cut*Math.cos(rad/2)**2/Math.max(1e-6,Math.sin(rad/2));
  const cap=Math.min(last.cap/KT,first.cap/KT,groundCurveSpeed(modelId,angle,radiusM,Math.max(20,Math.min(35,first.cap/KT))));
  const prefix=primitive(last.a,enter,last.phase,last.cap/KT),curve=primitive(enter,exit,"Taxi-in",cap,b),suffix=primitive(exit,first.b,first.phase,first.cap/KT);
  return {parts:[prefix,curve,suffix],prefixKeep:prefix.length};
 }
