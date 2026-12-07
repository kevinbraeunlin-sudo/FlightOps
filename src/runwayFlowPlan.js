// Persistent, simulation-only METAR hysteresis, not a weather forecast or ATC rule.
// Observation time is real UTC; effective switch time is the simulation clock.
export const FLOW_CONFIRM_MS=30*60000,FLOW_NOTICE_MS=10*60000,FLOW_ADVANTAGE_KT=5;
const code=x=>typeof x==="string"&&/^(0[1-9]|[12][0-9]|3[0-6])$/.test(x);
const stamp=x=>Number.isSafeInteger(x)&&x>=0&&x<=Date.UTC(2100,0,3);
export function validateFlowPlans(raw){
 if(raw==null)return [];
 if(!Array.isArray(raw)||raw.length>1000)throw Error("Invalid runway flow plans");
 const seen=new Set();
 return raw.map(x=>{
  if(!Number.isSafeInteger(x?.airportId)||x.airportId<=0||seen.has(x.airportId)||!code(x.active)||!stamp(x.lastObservedAt)||x.candidate!=null&&(!code(x.candidate)||x.candidate===x.active||!stamp(x.firstObservedAt)||x.firstObservedAt>x.lastObservedAt)||x.candidate==null&&x.firstObservedAt!=null||x.switchAt!=null&&(!stamp(x.switchAt)||!x.candidate))throw Error("Invalid runway flow state");
  seen.add(x.airportId);return {airportId:x.airportId,active:x.active,lastObservedAt:x.lastObservedAt,candidate:x.candidate??null,firstObservedAt:x.firstObservedAt??null,switchAt:x.switchAt??null};
 });
}
export function flowAt(plan,at){
 return plan?.switchAt!=null&&at>=plan.switchAt?plan.candidate:plan?.active??null;
}
export function updateFlowPlan(previous,{airportId,flows,wind,wall,now,drainUntil=()=>now}){
 if(flows.length<2)return null;
 const valid=p=>p&&flows.some(f=>f.code===p.active)&&(!p.candidate||flows.some(f=>f.code===p.candidate));
 let p=valid(previous)?{...previous}:null;
 if(p?.switchAt!=null&&now>=p.switchAt)p={...p,active:p.candidate,candidate:null,firstObservedAt:null,switchAt:null};
 // Once announced, do not revoke a switch that may already have committed
 // aircraft taxiing toward the new end. Reassess after activation.
 if(p?.switchAt!=null)return p;
 if(!wind||!stamp(wind.observedAt)||wall-wind.observedAt>120*60000||wind.observedAt>wall+5*60000||p&&wind.observedAt<=p.lastObservedAt)return p;
 const score=f=>Number.isFinite(wind.direction)?wind.speedKt*Math.cos((wind.direction-f.heading)*Math.PI/180):0;
 const best=[...flows].sort((a,b)=>score(b)-score(a)||a.code.localeCompare(b.code))[0];
 if(!p)return {airportId,active:best.code,lastObservedAt:wind.observedAt,candidate:null,firstObservedAt:null,switchAt:null};
 const previousObserved=p.lastObservedAt;p.lastObservedAt=wind.observedAt;
 const current=flows.find(f=>f.code===p.active);
 if(!Number.isFinite(wind.direction)||wind.speedKt<3||best.code===p.active||score(best)-score(current)<FLOW_ADVANTAGE_KT){p.candidate=null;p.firstObservedAt=null;return p;}
 if(p.candidate!==best.code||wind.observedAt-previousObserved>90*60000){p.candidate=best.code;p.firstObservedAt=wind.observedAt;return p;}
 if(wind.observedAt-p.firstObservedAt>=FLOW_CONFIRM_MS)p.switchAt=Math.ceil(Math.max(now+FLOW_NOTICE_MS,drainUntil(p.active))/60000)*60000;
 return p;
}
export function flowWindowAllowed(plan,flow,start,end){
 if(!plan)return true;
 if(!flow||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return false;
 return flowAt(plan,start)===flow&&flowAt(plan,end-1)===flow;
}
export function flowSelectionEnvironment(env,dep,arr){
 return env?.flowPlans?.length?{...env,flowTimes:{departure:dep,arrival:arr}}:env;
}
