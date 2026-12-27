// Local session-only timings. No telemetry or persisted personal data.
const LIMIT=120,channels=new Map();
let testCapture=null;
// Exact aggregate measurements while recording. No additional frame arrays.
export function setTestPerformanceCapture(enabled){testCapture=enabled?new Map():null;}
export function takeTestPerformance(){if(!testCapture)return {};const result=Object.fromEntries(testCapture);testCapture.clear();return result;}
export function recordPerformance(name,ms){
 if(!Number.isFinite(ms)||ms<0)return;
 if(testCapture){let t=testCapture.get(name);if(!t){t={count:0,sum:0,max:0,over50:0,over100:0,over250:0,over1000:0};testCapture.set(name,t);}t.count++;t.sum+=ms;t.max=Math.max(t.max,ms);if(ms>50)t.over50++;if(ms>100)t.over100++;if(ms>250)t.over250++;if(ms>1000)t.over1000++;}
 let r=channels.get(name);
 if(!r){r={values:new Float64Array(LIMIT),next:0,count:0};channels.set(name,r);}
 r.values[r.next]=ms;r.next=(r.next+1)%LIMIT;r.count=Math.min(LIMIT,r.count+1);
}
export function performanceDiagnostics(){
 return Object.fromEntries([...channels].map(([name,r])=>{
  const a=Array.from(r.values.slice(0,r.count)).sort((x,y)=>x-y);
  return [name,{samples:r.count,last:Math.round(r.values[(r.next+LIMIT-1)%LIMIT]),p95:Math.round(a[Math.ceil(a.length*.95)-1]),max:Math.round(a.at(-1))}];
 }));
}
export function automaticCheckpointDue(lastStarted,wall){return wall-lastStarted>=1000;}

// Synchronous, job-scoped timings. Separate from the existing test recorder;
// nested captures and failures cannot leak measurements into another job.
let jobCapture=null,jobCounts=null;
export function capturePerformance(fn){
 const previous=jobCapture,previousCounts=jobCounts,own=new Map(),counts=new Map();jobCapture=own;jobCounts=counts;
 try{const value=fn();return {value,timings:Object.fromEntries(own),...(counts.size?{counts:Object.fromEntries(counts)}:{})};}
 finally{jobCapture=previous;jobCounts=previousCounts;}
}
// Counts are not timings; only successful jobs publish the aggregate.
export function countPerformance(name,amount=1){
 if(jobCounts&&Number.isSafeInteger(amount)&&amount>0)jobCounts.set(name,(jobCounts.get(name)??0)+amount);
}
export function measurePerformance(name,fn){
 if(!jobCapture)return fn();
 const at=performance.now();
 try{return fn();}
 finally{jobCapture.set(name,(jobCapture.get(name)??0)+performance.now()-at);}
}
export function recordJobPerformance(timings){
 for(const [name,ms] of Object.entries(timings??{}))recordPerformance(name,ms);
}
