import {airportAdmission} from "./airportAdmission.js";
// Simplified FlightOps simulation geometry only — not operational navigation.
import {flowAt} from "./runwayFlowPlan.js";
import {surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
import {operatingRunwaySelection} from "./airportOperatingProfiles.js";
const R=3440.065,rad=Math.PI/180,deg=180/Math.PI,MIN=60000;
const wrap=n=>((n+540)%360+360)%360-180;
const norm=n=>((n%360)+360)%360;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const point=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
export function distance(a,b){const p=a.lat*rad,q=b.lat*rad,d=(b.lng-a.lng)*rad;return R*2*Math.asin(Math.sqrt(clamp(Math.sin((q-p)/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(d/2)**2,0,1)));}
export function bearing(a,b){const p=a.lat*rad,q=b.lat*rad,d=(b.lng-a.lng)*rad;return norm(Math.atan2(Math.sin(d)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(d))*deg);}
export function offset(a,heading,nm){const p=a.lat*rad,l=a.lng*rad,h=heading*rad,d=nm/R,q=Math.asin(clamp(Math.sin(p)*Math.cos(d)+Math.cos(p)*Math.sin(d)*Math.cos(h),-1,1));return {lat:q*deg,lng:wrap((l+Math.atan2(Math.sin(h)*Math.sin(d)*Math.cos(p),Math.cos(d)-Math.sin(p)*Math.sin(q)))*deg)};}
export function interpolate(a,b,t){const d=distance(a,b);return d<1e-8?{lat:a.lat,lng:a.lng}:offset(a,bearing(a,b),d*clamp(t,0,1));}
export function windComponents(heading,wind){if(!wind||!Number.isFinite(wind.direction)||!Number.isFinite(wind.speedKt))return null;const angle=(wind.direction-heading)*rad;return {headwindKt:wind.speedKt*Math.cos(angle),crosswindKt:wind.speedKt*Math.sin(angle)};}
// Resolve the day from the actual observation, not the fetch time; avoid stale or future reports.
export function parseMetar(raw,icao,wall){
 if(typeof raw!=="string"||raw.length>2000||!Number.isFinite(wall))return null;
 const parts=raw.trim().split(/\s+/),i=parts[0]==="METAR"||parts[0]==="SPECI"?1:0;
 if(parts[i]!==icao||parts.includes("NIL"))return null;
 const stamp=parts[i+1]?.match(/^(\d{2})(\d{2})(\d{2})Z$/),w=parts.slice(i+2).find(x=>/^(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS|KMH)$/.test(x))?.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)$/);
 if(!stamp||!w)return null;const now=new Date(wall),day=+stamp[1],h=+stamp[2],m=+stamp[3];if(day<1||day>31||h>23||m>59)return null;
 const candidates=[-1,0,1].map(n=>Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+n,day,h,m)).filter(t=>new Date(t).getUTCDate()===day&&t<=wall+5*MIN).sort((a,b)=>b-a),observedAt=candidates[0];
 if(!Number.isFinite(observedAt)||wall-observedAt>120*MIN)return null;
 const direction=w[1]==="VRB"?null:+w[1],factor=w[4]==="MPS"?1.943844:w[4]==="KMH"?1/1.852:1;
 if(direction!==null&&direction>360)return null;
 const speedKt=+w[2]*factor,gustKt=w[3]?+w[3]*factor:null;if(speedKt>300||gustKt!==null&&gustKt>300)return null;
 return {direction:direction===null?null:norm(direction),speedKt,gustKt,observedAt,raw:raw.slice(0,500)};
}
// Airport-scoped simulator runway direction restrictions, independent of wind ranking.
export function runwayAllowed(airport,ident,operation,modelId=null){
 const code=String(airport?.icao||airport?.ident||airport||"").toUpperCase();
 if(!surfaceRunwayAllowed(airport,ident,modelId))return false;
 if(code!=="EDDF")return true;
 if(ident==="36")return false;
 if(ident==="18")return operation!=="arrival";
 if(["07L","25R"].includes(ident))return operation!=="departure"&&!(operation==="arrival"&&/^(a380-|747-|md-11$)/.test(modelId||""));
 return true;
}
export function rankedRunways(runways,wind,preferredHeading=0,{airport,operation,modelId}={}){
 const ends=[];
 for(const r of runways||[]){
  if(r.closed||!point(r.lePoint)||!point(r.hePoint)||distance(r.lePoint,r.hePoint)<.05)continue;
  for(const [ident,physicalThreshold,opposite,displaced] of [[r.le,r.lePoint,r.hePoint,r.leDisplacedM],[r.he,r.hePoint,r.lePoint,r.heDisplacedM]]){
   if(typeof ident!=="string"||!/^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(ident)||!runwayAllowed(airport,ident,operation,modelId))continue;
   const physicalM=distance(physicalThreshold,opposite)*1852;
   if(operation==="arrival"&&displaced!=null&&(!Number.isFinite(displaced)||displaced<0||displaced>=physicalM-100))continue;
   const threshold=operation==="arrival"&&displaced>0?offset(physicalThreshold,bearing(physicalThreshold,opposite),displaced/1852):physicalThreshold;
   const heading=bearing(threshold,opposite),c=windComponents(heading,wind);
   ends.push({ident,threshold,opposite,heading,lengthFt:operation==="arrival"&&displaced>0?Math.min(r.lengthFt||Infinity,distance(threshold,opposite)*6076.12):r.lengthFt||distance(threshold,opposite)*6076.12,hard:/ASP|CON|BIT|PAV|MAC|TARM/i.test(r.surface||""),wind:wind||null,headwindKt:c?.headwindKt??null,crosswindKt:c?.crosswindKt??null});
  }
 }
 // Prefer paved runways when present; no claim of aircraft-specific performance clearance.
 const pool=ends.some(r=>r.hard)?ends.filter(r=>r.hard):ends;
 const useWind=wind&&wind.speedKt>0&&wind.direction!==null;
 pool.sort((a,b)=>{const delta=useWind?b.headwindKt-a.headwindKt:0;return Math.abs(delta)>.1?delta:b.lengthFt-a.lengthFt||Math.abs(wrap(a.heading-preferredHeading))-Math.abs(wrap(b.heading-preferredHeading))||a.ident.localeCompare(b.ident);});
 return pool;
}
export function chooseRunway(runways,wind,preferredHeading=0,options={}){return rankedRunways(runways,wind,preferredHeading,options)[0]||null;}
export function airportRunwaySelection(airport,heading,operation,env,profile=null,modelId=null){
 const w=env?.winds?.[airport.id],wind=w&&env.wall-w.observedAt<=120*MIN&&env.wall>=w.observedAt-5*MIN?w:null;
 const runways=env?.runways?.[airport.id];
 let ranked=rankedRunways(runways,wind,heading,{airport,operation,modelId});
 if(env?.nativeValidation?.kind==="admitted-native-v1")ranked=ranked.filter(r=>airportAdmission.entryFor(airport)?.combinations.some(c=>c.modelId===modelId&&c.direction===operation&&c.runwayEnd===r.ident)&&(r.headwindKt==null||r.headwindKt>=-10)&&(r.crosswindKt==null||Math.abs(r.crosswindKt)<=25));
 if(!profile?.airportPreferences?.some(p=>p.airportId===airport.id&&(p.operatingRules?.length||p.operatingConfigurations?.length)))return {flow:null,restricted:false,runways:ranked};
 const all=rankedRunways(runways,wind,0,{airport}),reference=all[0]?.heading??0;
 const flowPlan=env?.flowPlans?.find(p=>p.airportId===airport.id),at=env?.flowTimes?.[operation],forced=Number.isFinite(at)?flowAt(flowPlan,at):null;
 const selection=operatingRunwaySelection(profile,airport.id,operation,ranked,wind,reference,all,modelId,forced);
 if(selection.restricted&&!selection.runways.length)return {...selection,block:!Array.isArray(runways)?"runway catalogue not loaded":selection.block,wind:wind?{direction:wind.direction,speedKt:wind.speedKt}:null};
 return selection;
}
export function airportRunwayCandidates(airport,heading,operation,env,profile=null,modelId=null){return airportRunwaySelection(airport,heading,operation,env,profile,modelId).runways;}
export function validateRunwayChoice(r){
 if(r==null)return null;
 if(!/^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(r.ident)||!point(r.threshold)||!point(r.opposite)||!Number.isFinite(r.heading)||r.heading<0||r.heading>=360||distance(r.threshold,r.opposite)<.05||!Number.isFinite(r.lengthFt)||r.lengthFt<=0)throw Error("Invalid simulated runway");
 let wind=null;if(r.wind!=null){const w=r.wind;if(!(w.direction===null||Number.isFinite(w.direction)&&w.direction>=0&&w.direction<360)||!Number.isFinite(w.speedKt)||w.speedKt<0||w.speedKt>300||!(w.gustKt===null||Number.isFinite(w.gustKt)&&w.gustKt>=0&&w.gustKt<=300)||!Number.isSafeInteger(w.observedAt)||typeof w.raw!=="string"||w.raw.length>500)throw Error("Invalid METAR snapshot");wind={direction:w.direction,speedKt:w.speedKt,gustKt:w.gustKt,observedAt:w.observedAt,raw:w.raw};}
 if(r.operatingFlow!=null&&!/^(0[1-9]|[12][0-9]|3[0-6])$/.test(r.operatingFlow))throw Error("Invalid runway operating flow");
 const c=windComponents(r.heading,wind);return {...(r.operatingFlow?{operatingFlow:r.operatingFlow}:{}),ident:r.ident,threshold:{lat:r.threshold.lat,lng:r.threshold.lng},opposite:{lat:r.opposite.lat,lng:r.opposite.lng},heading:r.heading,lengthFt:r.lengthFt,hard:!!r.hard,wind,headwindKt:c?.headwindKt??null,crosswindKt:c?.crosswindKt??null};
}
export function validateRunwayPlan(p){if(!p||typeof p.departureLocked!=="boolean"||typeof p.arrivalLocked!=="boolean"||!p.departureLocked&&p.departure||!p.arrivalLocked&&p.arrival)throw Error("Invalid runway plan");return {departureLocked:p.departureLocked,arrivalLocked:p.arrivalLocked,departure:validateRunwayChoice(p.departure),arrival:validateRunwayChoice(p.arrival)};}
// Provisional simulator kinematics, not aircraft performance data. Fixed timing is
// independent of scheduled block time. No taxi model or weight-dependent V-speeds yet.
export function departureMotion(runway,profile=null){
 const length=distance(runway.threshold,runway.opposite),targetKt=profile?.rotationKt??145,nominalSeconds=profile?.takeoffSeconds??35;
 const seconds=Math.min(nominalSeconds, length*.9*7200/targetKt);
 const rotationDistance=targetKt*seconds/7200;
 const rotation=offset(runway.threshold,runway.heading,rotationDistance);
 const exit=offset(runway.opposite,runway.heading,5);
 const climbSeconds=distance(rotation,exit)*3600/((targetKt+(profile?.climbIAS??250))/2);
 return {seconds,rotationDistance,rotation,exit,climbSeconds,targetKt};
}
export function phaseTimes(f){
 const duration=f.arrival-f.departure,approachStart=f.arrival-Math.min(20*MIN,duration*.4),dep=f.runwayPlan?.departure;
 const motion=dep?departureMotion(dep):null;
 return {climbEnd:Math.min(approachStart,f.departure+(motion?(motion.seconds+motion.climbSeconds)*1000:Math.min(5*MIN,duration*.15))),approachStart};
}
export function lockRunways(f,until,env,profile=null,modelId=null){
 if(!f.runwayPlan)return f;let p=f.runwayPlan;
 const select=(a,h,operation)=>airportRunwayCandidates(a,h,operation,env,profile,modelId)[0]||null;
 if(!p.departureLocked&&until>=f.departure)p={...p,departureLocked:true,departure:select(f.origin,bearing(f.origin,f.destination),"departure")};
 if(!p.arrivalLocked&&until>=phaseTimes(f).approachStart)p={...p,arrivalLocked:true,arrival:select(f.destination,bearing(f.origin,f.destination),"arrival")};
 return p===f.runwayPlan?f:{...f,runwayPlan:p};
}
export function approachPoints(runway,entry){
 const h=runway.heading,t=runway.threshold,final=offset(t,h+180,12),roll=interpolate(t,runway.opposite,.55);
 const candidates=[-1,1].map(side=>{const start=offset(offset(t,h,1),h+side*90,4),base=offset(final,h+side*90,4);return {start,base,side};});
 candidates.sort((a,b)=>distance(entry,a.start)-distance(entry,b.start));
 const {start,base,side}=candidates[0];return {entry,start,base,final,threshold:t,roll,side};
}
// Segment time proportional to distance / illustrative phase speed, constrained by existing block time.
function pathAt(segments,t,durationMs){
 const weights=segments.map(s=>Math.max(.0001,distance(s.a,s.b)/s.speed)),total=weights.reduce((a,b)=>a+b,0);let remaining=clamp(t,0,1)*total;
 for(let i=0;i<segments.length;i++){const s=segments[i];if(remaining<=weights[i]||i===segments.length-1){const p=interpolate(s.a,s.b,remaining/weights[i]);return {...p,heading:distance(p,s.b)>.00001?bearing(p,s.b):bearing(s.a,s.b),phase:s.phase,runway:s.runway,phaseProgress:clamp(remaining/weights[i],0,1),groundSpeedKt:durationMs>0?distance(s.a,s.b)*total/weights[i]*3600000/durationMs:0,airborne:s.phase!=="Landing"};}remaining-=weights[i];}
}
export function plannedPosition(f,now){
 const p=f.runwayPlan,{climbEnd,approachStart}=phaseTimes(f),dep=p.departure,arr=p.arrival;
 const motion=dep?departureMotion(dep):null,exit=motion?motion.exit:f.origin;
 const cruiseDistance=distance(exit,f.destination),entry=interpolate(exit,f.destination,cruiseDistance>0?1-Math.min(32,cruiseDistance*.45)/cruiseDistance:1);
 const segment=(a,b,speed,phase,runway)=>({a,b,speed,phase,runway});
 if(now<climbEnd&&dep){
  const elapsed=Math.max(0,(now-f.departure)/1000);
  if(elapsed<motion.seconds){const u=clamp(elapsed/motion.seconds,0,1);return {...offset(dep.threshold,dep.heading,motion.rotationDistance*u*u),heading:dep.heading,phase:"Takeoff",runway:dep.ident,groundSpeedKt:motion.targetKt*u,airborne:false};}
  const u=clamp((elapsed-motion.seconds)/Math.max(.001,(climbEnd-f.departure)/1000-motion.seconds),0,1),v0=motion.targetKt,v1=250;
  const fraction=(v0*u+(v1-v0)*u*u/2)/((v0+v1)/2),pos=interpolate(motion.rotation,exit,fraction);
  return {...pos,heading:bearing(motion.rotation,exit),phase:"Climb",runway:dep.ident,groundSpeedKt:(v0+(v1-v0)*u)*motion.climbSeconds/Math.max(.001,(climbEnd-f.departure)/1000-motion.seconds),airborne:true};
 }
 if(now<approachStart){const start=dep?climbEnd:f.departure;return pathAt([segment(exit,entry,400,"En route",null)],(now-start)/(approachStart-start),approachStart-start);}
 if(!arr)return pathAt([segment(entry,f.destination,180,"Approach",null)],(now-approachStart)/(f.arrival-approachStart),f.arrival-approachStart);
 const a=approachPoints(arr,entry),r=arr.ident;
 return pathAt([segment(entry,a.start,230,"Approach",r),segment(a.start,a.base,190,"Downwind",r),segment(a.base,a.final,170,"Base",r),segment(a.final,a.threshold,140,"Final",r),segment(a.threshold,a.roll,70,"Landing",r)],(now-approachStart)/(f.arrival-approachStart),f.arrival-approachStart);
}
