// GO-12: deterministic in-motion continuation on an existing mapped straight taxi primitive.
// Simulation only; no clearance, conflict reservation or live dispatcher integration here.
import {buildStandDeparturePlan,standDeparturePosition} from "./standDeparture.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {offset} from "./runwayPlanning.js";
const EPS=1e-6,KT=.514444,MAX_MS=45*60000;
const invalid=reason=>{throw Error(reason);};
export function normalizeDynamicHold(raw){
 if(raw?.version!==1||!Number.isSafeInteger(raw.atMs)||raw.atMs<1||raw.atMs>=MAX_MS||
 !Number.isSafeInteger(raw.waitMs)||raw.waitMs<1000||raw.waitMs>15*60000)invalid("Invalid dynamic hold command");
 return {version:1,atMs:raw.atMs,waitMs:raw.waitMs};
}
// Input is a freshly reconstructed, unscaled stand departure plan. One command per plan.
export function continueDeparture(base,raw,modelId,dynamicsVersion=0){
 const command=normalizeDynamicHold(raw),forward=base.forward,reverseMs=base.reverse?.durationMs??0;
 if(!forward?.segments?.length||base.durationMs!==forward.durationMs+reverseMs||
 forward.segments.some(s=>s.phase==="Hold short")||command.atMs<=reverseMs||command.atMs>=base.durationMs)
  invalid("Hold requires a moving, unmodified forward departure");
 const t=(command.atMs-reverseMs)/1000,ss=forward.segments,i=ss.findIndex(s=>t>=s.start&&t<s.end),s=ss[i];
 if(!s||s.phase!=="Taxi-out"||s.p.control||s.pivot||s.to<=s.from)invalid("No straight taxi segment at checkpoint");
 const p=s.p,{acceleration:A,deceleration:D}=taxiDynamics(modelId,dynamicsVersion),u=(t-s.start)/s.seconds;
 const v=s.v0+(s.v1-s.v0)*u;
 const mean=(s.v0+s.v1)/2;
 const from=s.from+(s.to-s.from)*(s.v0*u+(s.v1-s.v0)*u*u/2)/mean;
 let j=i;while(j+1<ss.length&&ss[j+1].p===p&&ss[j+1].phase==="Taxi-out")j++;
 const end=ss[j].to,endV=ss[j].v1,brakeM=v*v/(2*D),stop=from+brakeM,remaining=end-stop;
 if(v<EPS||v>p.cap+EPS||remaining<Math.max(1,endV*endV/(2*A)+.01))
  invalid("Insufficient straight taxi distance for braking and safe rejoin");
 // Preserve previous segments, including the elapsed part of the active segment.
 const segments=ss.slice(0,i);let elapsed=t;
 if(t-s.start>EPS)segments.push({...s,to:from,v1:v,end:t,seconds:t-s.start});
 function step(a,b,v0,v1,seconds,phase="Taxi-out"){
  if(seconds<=EPS)return;
  segments.push({p,from:a,to:b,v0,v1,start:elapsed,end:elapsed+seconds,seconds,phase,pivot:false});
  elapsed+=seconds;
 }
 step(from,stop,v,0,v/D);
 const stoppedAt=elapsed;
 step(stop,stop,0,0,command.waitMs/1000,"Hold short");
 const resumeAt=elapsed;
 const peak=Math.min(p.cap,Math.sqrt((2*remaining*A*D+A*endV*endV)/(A+D)));
 if(peak+EPS<endV)invalid("Cannot rejoin original velocity");
 const up=peak*peak/(2*A),down=Math.max(0,(peak*peak-endV*endV)/(2*D)),cruise=Math.max(0,remaining-up-down);
 step(stop,stop+up,0,peak,peak/A);
 step(stop+up,end-down,peak,peak,cruise/peak);
 step(end-down,end,peak,endV,(peak-endV)/D);
 const shift=elapsed-ss[j].end;
 if(shift<-EPS)invalid("Dynamic hold shortened departure");
 for(const tail of ss.slice(j+1))segments.push({...tail,start:tail.start+shift,end:tail.end+shift});
 const durationMs=Math.round(segments.at(-1).end*1000),total=reverseMs+durationMs;
 if(total>MAX_MS)invalid("Dynamic ground time budget exceeded");
 const plan={...base,forward:{...forward,segments,durationMs},durationMs:total};
 return {plan,command,stoppedAtMs:reverseMs+stoppedAt*1000,resumeAtMs:reverseMs+resumeAt*1000,
  rejoinAtMs:reverseMs+elapsed*1000,delayMs:total-base.durationMs,brakeM};
}
export function dynamicDeparturePosition(base,continuation,ms){
 // Exact historical samples, including the instant the command is issued.
 return standDeparturePosition(!continuation||ms<=continuation.command.atMs?base:continuation.plan,ms);
}
// Deterministic fictional, connected geometry; the real production motion functions are used.
export function dynamicHoldFixture(modelId="a320neo"){
 const a={lat:48.35,lng:11.78},b=offset(a,90,.32),c=offset(b,180,.12);
 return {modelId,points:[a,b,c],base:buildStandDeparturePlan([a,b,c],22.5,modelId,{mode:"rollout"},1)};
}
