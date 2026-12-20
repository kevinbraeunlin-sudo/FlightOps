// Versioned, provisional simulation parameters. Not real-world flight planning data.
// IAS is approximated by CAS; ISA atmosphere, no upper winds in version 1.
import {landingBrakePlan} from "./landingBrake.js";
import {roundedAirTrack,roundedAirTrackV4,airTrackPosition} from "./airborneTrack.js";
import {AIRCRAFT_PROFILES} from "./aircraftProfiles.js";
import {BOEING_LEGACY_PERFORMANCE_PROFILES} from "./boeingProfiles.js";
import {distance,bearing,interpolate,offset,departureMotion,approachPoints,airportRunwayCandidates} from "./runwayPlanning.js";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t;
const FT=.3048,KT=.514444,SEA=340.294;
// v7 activates the new Boeing calibration. Both untagged/old v1–5 and the
// already-published v207 revision 6 retain their pre-release Boeing performance.
export const LEGACY_PERFORMANCE_VERSION=5,BOEING_PRE_RELEASE_VERSION=6,PERFORMANCE_VERSION=7;
// A missing tag on a saved POE state is the pre-v206 calibration.
export function pinnedPerformanceVersion(state){const version=state?.performanceVersion??LEGACY_PERFORMANCE_VERSION;if(!Number.isInteger(version)||version<1||version>PERFORMANCE_VERSION)throw Error("Unsupported flight performance version");return version;}
export function versionedPerformanceSource(id,version=PERFORMANCE_VERSION){return version<=BOEING_PRE_RELEASE_VERSION&&Object.hasOwn(BOEING_LEGACY_PERFORMANCE_PROFILES,id)?BOEING_LEGACY_PERFORMANCE_PROFILES[id]:AIRCRAFT_PROFILES[id];}
export const ACCELERATION_HEIGHT_AGL_FT=1500;
export function performanceProfile(id,version=PERFORMANCE_VERSION){
 const a=versionedPerformanceSource(id,version);if(!a)return null;
 const wide=/^a(33|35|38)|^7(47|67|77|87)/.test(id),heavy=id==="a380-800"||id.startsWith("747");
 return {id,cruiseMach:a.cruiseMach,ceilingFt:a.ceilingFt,climbIAS:a.climbIAS??(wide?300:290),descentIAS:a.descentIAS??280,climbFpm:a.climbFpm??(heavy?1400:wide?1700:2200),approachIAS:a.approachIAS??(heavy?150:145),...(a.profileStatus==="provisional-game-calibration"?{rotationKt:a.rotationKt,takeoffSeconds:a.takeoffSeconds}:{}),...(version>=5&&a.turboprop?{turboprop:true,rotationKt:a.rotationKt,takeoffSeconds:a.takeoffSeconds,cruiseTasKt:a.cruiseTasKt,downwindIAS:a.downwindIAS,baseIAS:a.baseIAS,interceptIAS:a.interceptIAS}:{})};
}
export function isa(altFt){
 const h=clamp(altFt*FT,-600,16000),temp=Math.max(216.65,288.15-.0065*h);
 const pressure=h<=11000?101325*(temp/288.15)**5.25588:22632.06*Math.exp(-9.80665*(h-11000)/(287.05287*temp));
 return {pressure,temp,soundKt:Math.sqrt(1.4*287.05287*temp)/KT};
}
export function casToTas(ias,altFt){
 const a=isa(altFt),qc=101325*((1+.2*(ias*KT/SEA)**2)**3.5-1);
 return Math.sqrt(5*((1+qc/a.pressure)**(2/7)-1))*a.soundKt;
}
export function tasToCas(tas,altFt){
 const a=isa(altFt),qc=a.pressure*((1+.2*(tas/a.soundKt)**2)**3.5-1);
 return Math.sqrt(5*((1+qc/101325)**(2/7)-1))*SEA/KT;
}
export function targetTas(p,phase,alt,field=0){
 if(p.turboprop){const ias=phase==="Descent"?p.descentIAS:p.climbIAS;return phase==="Cruise"?Math.min(p.cruiseTasKt,casToTas(ias,alt)):Math.min(p.cruiseTasKt,casToTas(ias,alt));}
 const above=Math.max(0,alt-field),low=phase==="Climb"?lerp(145,250,clamp(above/3000,0,1)):250;
 const high=phase==="Descent"?p.descentIAS:p.climbIAS;
 const cas=alt<=10000?low:lerp(250,high,clamp((alt-10000)/2000,0,1));
 return Math.min(casToTas(cas,alt),p.cruiseMach*isa(alt).soundKt);
}
// Initial IAS is derived from the simulated rotation/handoff speed, not a
// certified V2 calculation. GS/TAS can increase even at constant IAS.
export function departureClimbTas(p,alt,field,initialIas){
 const progress=clamp((alt-field-ACCELERATION_HEIGHT_AGL_FT)/3000,0,1);
 if(p.turboprop)return Math.min(p.cruiseTasKt,casToTas(lerp(initialIas,p.climbIAS,progress),alt));
 const cleanIas=alt<=10000?250:lerp(250,p.climbIAS,clamp((alt-10000)/2000,0,1));
 return Math.min(casToTas(lerp(initialIas,cleanIas,progress),alt),p.cruiseMach*isa(alt).soundKt);
}
const elevation=a=>Number.isFinite(a.elevationFt)?a.elevationFt:0;
const keyPoint=a=>[a.lat,a.lng,a.elevationFt??null];
function track(points){
 const legs=[];let total=0;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],nm=distance(a,b);if(nm>1e-7){legs.push({a,b,start:total,end:total+nm,nm});total+=nm;}}
 return {legs,total};
}
function atDistance(t,nm){const s=clamp(nm,0,t.total),l=t.legs.find(x=>s<x.end-1e-9)||t.legs.at(-1);if(!l)return null;const p=interpolate(l.a,l.b,(s-l.start)/l.nm);return {...p,heading:distance(p,l.b)>1e-6?bearing(p,l.b):bearing(l.a,l.b)};}
function vertical(p,a,b,phase,field,approach=false,continuous=false,startSpeed=null,endSpeed=null,initialClimbIas=null){
 const approachIas=p.downwindIAS??230;
 const pieces=[];let count=Math.ceil(Math.abs(b-a)/500),nm=0,seconds=0;
 const levels=Array.from({length:count+1},(_,i)=>count?lerp(a,b,i/count):a);
 if(initialClimbIas!=null&&phase==="Climb"){
  for(const h of [field+ACCELERATION_HEIGHT_AGL_FT,field+ACCELERATION_HEIGHT_AGL_FT+3000,10000,12000])if(h>a&&h<b&&!levels.some(x=>Math.abs(x-h)<1e-8))levels.push(h);
  levels.sort((a,b)=>a-b);count=levels.length-1;
 }
 for(let i=0;i<count;i++){const h0=levels[i],h1=levels[i+1],h=(h0+h1)/2,v=approach?casToTas(lerp(approachIas,tasToCas(targetTas(p,phase,h,field),h),clamp((h-b)/2000,0,1)),h):targetTas(p,phase,h,field);
 const rate=phase==="Climb"?p.climbFpm*lerp(1,.48,clamp(h/40000,0,1)):Math.min(2400,v*6076.12*Math.tan(3*Math.PI/180)/60);
 const dt=Math.abs(h1-h0)/rate*60;
 const target=h=>initialClimbIas!=null&&phase==="Climb"?departureClimbTas(p,h,field,initialClimbIas):approach?casToTas(lerp(approachIas,tasToCas(targetTas(p,phase,h,field),h),clamp((h-b)/2000,0,1)),h):targetTas(p,phase,h,field);
 // v3 uses continuous endpoint speeds. Preserve historical v1/v2 timings.
 const v0=continuous?(i===0&&startSpeed!=null?startSpeed:target(h0)):v,v1=continuous?(i===count-1&&endSpeed!=null?endSpeed:target(h1)):v,gs=continuous?(v0+v1)/2:v,d=gs*dt/3600;
 pieces.push({phase,h0,h1,seconds:dt,nm:d,gs,...(continuous?{v0,v1,accel:true}:{})});nm+=d;seconds+=dt;}
 return {pieces,nm,seconds};
}
function candidates(nm,p,min){
 const band=p.turboprop?(nm<120?[10000,12000,14000,16000]:nm<220?[14000,16000,18000,20000]:[18000,20000,22000,24000,25000]):nm<120?[16000,18000,20000]:nm<220?[22000,24000,26000,28000]:nm<450?[30000,32000,34000,35000,36000]:[31000,33000,35000,37000,39000,41000];
 return [...new Set([...band.filter(h=>h>=min&&h<=p.ceilingFt),...Array.from({length:Math.max(0,Math.floor((band[0]-min)/2000)+1)},(_,i)=>band[0]-i*2000).filter(h=>h>=min&&h<=p.ceilingFt)])];
}
function geometry(origin,destination,runwayPlan,p=null){
 const dep=runwayPlan?.departure,arr=runwayPlan?.arrival,dm=dep?departureMotion(dep,p?.rotationKt?p:null):null;
 const start=dm?dm.rotation:origin,exit=dm?dm.exit:origin,ap=arr?approachPoints(arr,exit):null;
 const path=track([start,exit,ap?ap.start:destination]);
 return {dep,arr,dm,ap,path,startAlt:elevation(origin),endAlt:elevation(destination),reference:Number.isFinite(origin.elevationFt)&&Number.isFinite(destination.elevationFt)?"MSL":"REL"};
}
function build(p,g,cruiseFt,minimumCruise=120,version=PERFORMANCE_VERSION,groundArrival=null){
 const {dep,arr,dm,ap,startAlt,endAlt}=g,approachAlt=endAlt+(arr?4200:0);
 let path=g.path;
 if(cruiseFt<Math.max(startAlt,approachAlt)||cruiseFt>p.ceilingFt||path.total<=0)return null;
 const downwind=p.downwindIAS??230,baseIAS=p.baseIAS??200,intercept=p.interceptIAS??180,downwindEnd=p.turboprop?Math.max(baseIAS,downwind-10):220;
 const continuous=version>=3,modern=version>=4,cruiseSpeed=targetTas(p,"Cruise",cruiseFt,startAlt),initialIas=modern?(dm?tasToCas(dm.targetKt,startAlt):(p.rotationKt??145)):null;
 const up=vertical(p,startAlt,cruiseFt,"Climb",startAlt,false,continuous,dm?.targetKt??null,cruiseSpeed,initialIas);
 // v4 starts its first turn only after runway clearance and the initial
 // climb; use a larger tangent-connected fillet instead of the short v3 bend.
 if(modern&&dm){
  const initialNm=up.pieces.filter(s=>s.h1<=startAlt+ACCELERATION_HEIGHT_AGL_FT+1e-7).reduce((sum,s)=>sum+s.nm,0);
  const clearance=Math.max(distance(dm.rotation,dep.opposite)+.5,initialNm);
  const vertex=offset(dm.rotation,dep.heading,clearance+4.5);
  path=track([dm.rotation,vertex,ap?ap.start:g.path.legs.at(-1).b]);
 }
 const points=[path.legs[0].a,...path.legs.map(l=>l.b),...(ap?[ap.base,ap.final,offset(ap.threshold,arr.heading+180,10),offset(ap.threshold,arr.heading+180,8),offset(ap.threshold,arr.heading+180,3),ap.threshold]:[])];
 const rounded=continuous?(modern?roundedAirTrackV4(points,p.id):roundedAirTrack(points)):null;
 const coreEnd=rounded?rounded.marks[path.legs.length]:path.total;
 const down=vertical(p,cruiseFt,approachAlt,"Descent",endAlt,version>=2&&!!arr,continuous,cruiseSpeed,arr?casToTas(downwind,approachAlt):null);
 const remaining=coreEnd-up.nm-down.nm,cruiseSeconds=remaining/cruiseSpeed*3600;
 if(remaining<0||cruiseSeconds<minimumCruise)return null;
 let seconds=0,nm=0;const segments=[];
 const add=s=>{if(s.seconds<=0)return;segments.push({...s,start:seconds,end:seconds+s.seconds});seconds+=s.seconds;};
 if(dm)add({phase:"Takeoff",runway:dep.ident,seconds:dm.seconds,a:dep.threshold,b:dm.rotation,h0:startAlt,h1:startAlt,v0:0,v1:dm.targetKt,accel:true});
 const core=[...up.pieces,{phase:"Cruise",h0:cruiseFt,h1:cruiseFt,seconds:cruiseSeconds,nm:remaining,gs:cruiseSpeed},...down.pieces];
 for(const s of core){add({...s,path:rounded??path,d0:nm,d1:nm+s.nm,v0:s.v0??s.gs,v1:s.v1??s.gs});nm+=s.nm;}
 const append=(a,b,phase,h0,h1,ias)=>{const gs=casToTas(ias,(h0+h1)/2);add({phase,runway:arr.ident,a,b,h0,h1,v0:gs,v1:gs,seconds:distance(a,b)/gs*3600});};
 if(ap){
  if(version===1){append(ap.start,ap.base,"Downwind",endAlt+4200,endAlt+3800,210);append(ap.base,ap.final,"Base",endAlt+3800,endAlt+3800,180);append(ap.final,ap.threshold,"Final",endAlt+3800,endAlt,p.approachIAS);}
  else {
   // IAS targets; convert to TAS at each endpoint. Calm-wind GS is TAS.
   // Split into short pieces so altitude-dependent speed and motion stay consistent.
   const approachLeg=(a,b,phase,h0,h1,ias0,ias1,stage)=>{
    const nm=distance(a,b),count=Math.max(1,Math.ceil(nm/.5));
    for(let i=0;i<count;i++){const u=i/count,w=(i+1)/count,from=interpolate(a,b,u),to=interpolate(a,b,w),lo=lerp(h0,h1,u),hi=lerp(h0,h1,w),v0=casToTas(lerp(ias0,ias1,u),lo),v1=casToTas(lerp(ias0,ias1,w),hi);
     add({phase,stage,runway:arr.ident,a:from,b:to,h0:lo,h1:hi,v0,v1,accel:true,seconds:distance(from,to)*7200/(v0+v1)});
    }
   };
   if(rounded){
    const j=path.legs.length;
    const curvedLeg=(index,phase,h0,h1,i0,i1,stage)=>{
     const lo=rounded.marks[index],hi=rounded.marks[index+1],count=Math.max(1,Math.ceil((hi-lo)/.5));
     for(let i=0;i<count;i++){
      const u=i/count,w=(i+1)/count,d0=lerp(lo,hi,u),d1=lerp(lo,hi,w),a=airTrackPosition(rounded,d0),b=airTrackPosition(rounded,d1),hA=lerp(h0,h1,u),hB=lerp(h0,h1,w),v0=casToTas(lerp(i0,i1,u),hA),v1=casToTas(lerp(i0,i1,w),hB);
      add({phase,stage,runway:arr.ident,a,b,path:rounded,d0,d1,h0:hA,h1:hB,v0,v1,accel:true,seconds:(d1-d0)*7200/(v0+v1)});
     }
    };
    curvedLeg(j,"Downwind",endAlt+4200,endAlt+3800,downwind,downwindEnd,"Downwind");
    curvedLeg(j+1,"Base",endAlt+3800,endAlt+3800,downwindEnd,baseIAS,"Base");
    curvedLeg(j+2,"Final",endAlt+3800,endAlt+3800*(10/12),baseIAS,intercept,"Final intercept");
    curvedLeg(j+3,"Final",endAlt+3800*(10/12),endAlt+3800*(8/12),intercept,intercept,"Final intercept");
    curvedLeg(j+4,"Final",endAlt+3800*(8/12),endAlt+3800*(3/12),intercept,p.approachIAS,"ILS simulated");
    curvedLeg(j+5,"Final",endAlt+3800*(3/12),endAlt,p.approachIAS,p.approachIAS,"Stabilized final");
   }else{
   approachLeg(ap.start,ap.base,"Downwind",endAlt+4200,endAlt+3800,downwind,downwindEnd,"Downwind");
   approachLeg(ap.base,ap.final,"Base",endAlt+3800,endAlt+3800,downwindEnd,baseIAS,"Base");
   // 12 NM final; 180 IAS by 10 NM, simulated ILS capture at 8 NM,
   // VAPP reached by 3 NM (roughly 950 ft AGL). No real ILS receiver.
   const fp=t=>interpolate(ap.final,ap.threshold,t),height=t=>endAlt+3800*(1-t);
   const finalLeg=(u,w,i0,i1,stage)=>approachLeg(fp(u),fp(w),"Final",height(u),height(w),i0,i1,stage);
   finalLeg(0,2/12,baseIAS,intercept,"Final intercept");
   finalLeg(2/12,4/12,intercept,intercept,"Final intercept");
   finalLeg(4/12,9/12,intercept,p.approachIAS,"ILS simulated");
   finalLeg(9/12,1,p.approachIAS,p.approachIAS,"Stabilized final");
   }
  }
  const rollEnd=groundArrival&&!groundArrival.blocked?groundArrival.points[0]:ap.roll,rollNm=distance(ap.threshold,rollEnd),v0=version===1?p.approachIAS:casToTas(p.approachIAS,endAlt),v1=groundArrival?(groundArrival.blocked?0:groundArrival.entrySpeedKt):20;
  const landing=(a,b,from,to,seconds)=>add({phase:"Landing",runway:arr.ident,a,b,h0:endAlt,h1:endAlt,v0:from,v1:to,accel:true,seconds});
  if(groundArrival?.version>=3&&!groundArrival.blocked){
   const brake=landingBrakePlan(rollNm*1852,v0,v1);if(!brake)return null;
   const brakeEnd=brake.coastM>1e-6?interpolate(ap.threshold,rollEnd,brake.brakeM/(rollNm*1852)):rollEnd;
   landing(ap.threshold,brakeEnd,v0,v1,brake.brakeSeconds);
   if(brake.coastM>1e-6)landing(brakeEnd,rollEnd,v1,v1,brake.coastSeconds);
  }else landing(ap.threshold,rollEnd,v0,v1,rollNm*7200/(v0+v1));
 }
 return {segments,durationMs:Math.round(seconds*1000),cruiseFt,cruiseSeconds,reference:g.reference,runwayGeometry:!!dep&&!!arr};
}
// Flight performance is deterministic for the same route, aircraft and runway/arrival geometry.
const predictionCache=new Map();
export function cruisePredictions(origin,destination,modelId,runwayPlan=null,groundArrival=null){
 const key=JSON.stringify([origin,destination,modelId,runwayPlan,groundArrival]);
 if(predictionCache.has(key)){const value=predictionCache.get(key);predictionCache.delete(key);predictionCache.set(key,value);return value;}
 const value=solveCruisePredictions(origin,destination,modelId,runwayPlan,groundArrival);predictionCache.set(key,value);
 if(predictionCache.size>64)predictionCache.delete(predictionCache.keys().next().value);
 return value;
}
function solveCruisePredictions(origin,destination,modelId,runwayPlan,groundArrival){
 const p=performanceProfile(modelId);if(!p)return [];
 const g=geometry(origin,destination,runwayPlan,p),min=Math.ceil(Math.max(g.startAlt,g.endAlt+(g.arr?4200:0),6000)/1000)*1000,levels=candidates(distance(origin,destination),p,min);
 // Try the usual levels first, then lower levels only if none is feasible.
 const typical=levels.slice(0,distance(origin,destination)<120?3:distance(origin,destination)<220?4:distance(origin,destination)<450?5:6);
 const results=typical.map(h=>build(p,g,h,120,PERFORMANCE_VERSION,groundArrival)).filter(Boolean);
 if(!results.length)for(const h of levels.filter(h=>!typical.includes(h))){const plan=build(p,g,h,120,PERFORMANCE_VERSION,groundArrival);if(plan){results.push(plan);if(results.length>=3)break;}}
 if(!results.length){const low=build(p,g,Math.max(g.startAlt,g.endAlt+(g.arr?4200:0)),0,PERFORMANCE_VERSION,groundArrival);if(low)results.push(low);}
 return results.sort((a,b)=>a.durationMs-b.durationMs||a.cruiseFt-b.cruiseFt);
}
export function planAtLevel(origin,destination,modelId,runwayPlan,cruiseFt,version=PERFORMANCE_VERSION,groundArrival=null){
 const p=performanceProfile(modelId,version);return p?build(p,geometry(origin,destination,runwayPlan,p),cruiseFt,0,version,groundArrival):null;
}
export function selectPerformanceRunways(origin,destination,environment,profile=null,modelId=null){
 const select=(a,h,operation)=>airportRunwayCandidates(a,h,operation,environment,profile,modelId)[0]||null;
 const h=bearing(origin,destination);
 return {departureLocked:true,arrivalLocked:true,departure:select(origin,h,"departure"),arrival:select(destination,h,"arrival")};
}
const memo=new WeakMap();
export function flightMotionPlan(f){
 if(!f?.motionProfile)return null;
 let plan=memo.get(f);if(!plan){plan=planAtLevel(f.origin,f.destination,f.motionProfile.modelId,f.runwayPlan,f.motionProfile.cruiseFt,f.motionProfile.version,f.groundArrival);if(!plan)return null;memo.set(f,plan);}
 return plan;
}
export function performancePosition(f,now){
 const plan=flightMotionPlan(f);if(!plan)return null;
 const t=clamp((now-f.departure-(f.groundDeparture?.durationMs||0))/1000,0,plan.durationMs/1000),s=plan.segments.find(s=>t<s.end)||plan.segments.at(-1),u=clamp((t-s.start)/s.seconds,0,1),v=lerp(s.v0,s.v1,u);
 const frac=s.accel?(s.v0*u+(s.v1-s.v0)*u*u/2)/((s.v0+s.v1)/2):u;
 const pt=s.path?(s.path.rounded?airTrackPosition(s.path,lerp(s.d0,s.d1,frac)):atDistance(s.path,lerp(s.d0,s.d1,frac))):interpolate(s.a,s.b,frac);
 const alt=lerp(s.h0,s.h1,u),field=["Takeoff","Climb"].includes(s.phase)?elevation(f.origin):elevation(f.destination);
 return {...pt,heading:pt.heading??bearing(s.a,s.b),phase:s.phase,...(s.stage?{approachStage:s.stage}:{}),runway:s.runway??null,groundSpeedKt:v,indicatedSpeedKt:tasToCas(v,alt),altitudeFt:Math.round(alt),aglFt:Math.max(0,alt-field),altitudeReference:plan.reference,altitudeEstimated:true,airborne:s.phase!=="Takeoff"&&s.phase!=="Landing"};
}
export function validateMotionProfile(raw,flight){
 if(![1,2,3,4,5,6,PERFORMANCE_VERSION].includes(raw.version)||!performanceProfile(raw.modelId,raw.version)||!Number.isInteger(raw.cruiseFt))throw Error("Invalid performance flight profile");
 const plan=planAtLevel(flight.origin,flight.destination,raw.modelId,flight.runwayPlan,raw.cruiseFt,raw.version,flight.groundArrival);
 if(!plan||Math.abs(plan.durationMs-(flight.arrival-flight.departure-(flight.groundDeparture?.durationMs||0)-(flight.groundArrival?.durationMs||0)))>1)throw Error("Invalid performance flight duration");
 return {version:raw.version,modelId:raw.modelId,cruiseFt:raw.cruiseFt};
}
