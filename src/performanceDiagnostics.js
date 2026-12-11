// Local session-only timings. No telemetry or persisted personal data.
const LIMIT=120,channels=new Map();
export function recordPerformance(name,ms){
 if(!Number.isFinite(ms)||ms<0)return;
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
