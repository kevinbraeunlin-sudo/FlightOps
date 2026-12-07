// Deterministic simulation-only runway departure reservation kernel.
// Times are relative seconds. No real ATC separation or takeoff performance.
export function planDepartureQueue(requests,{bufferSeconds=10}={}){
 if(!Array.isArray(requests)||requests.length>1000||!Number.isFinite(bufferSeconds)||bufferSeconds<0||bufferSeconds>300)throw Error("Invalid queue");
 const ids=new Set();
 const sorted=requests.map(r=>{
  if(!Number.isSafeInteger(r.id)||r.id<=0||ids.has(r.id)||typeof r.runway!=="string"||!r.runway||typeof r.entry!=="string"||!r.entry||!Number.isFinite(r.readyAt)||r.readyAt<0||!Number.isFinite(r.occupancySeconds)||r.occupancySeconds<=0||r.occupancySeconds>600)throw Error("Invalid departure request");
  ids.add(r.id);return {...r};
 }).sort((a,b)=>a.readyAt-b.readyAt||a.id-b.id);
 const nextByRunway=new Map(),sequence=new Map();
 return sorted.map(r=>{
  const start=Math.max(r.readyAt,nextByRunway.get(r.runway)??0),end=start+r.occupancySeconds,next=end+bufferSeconds;
  nextByRunway.set(r.runway,next);const order=(sequence.get(r.runway)||0)+1;sequence.set(r.runway,order);
  return {...r,start,end,waitSeconds:start-r.readyAt,order};
 });
}
export function departureQueueFrame(plan,seconds){
 const at=Math.max(0,Number.isFinite(seconds)?seconds:0);
 const rows=plan.map(r=>({...r,status:at<r.readyAt?"Approaching":at<r.start?"Holding":at<r.end?"Runway occupied":"Departed",waited:Math.max(0,Math.min(at,r.start)-r.readyAt)}));
 const holding=rows.filter(r=>r.status==="Holding"),active=rows.filter(r=>r.status==="Runway occupied");
 return {at,rows,holding,active,departed:rows.filter(r=>r.status==="Departed").length,violations:active.length-new Set(active.map(r=>r.runway)).size};
}
export function queueLabRequests(count=6){
 if(![6,24,100].includes(count))throw Error("Unknown queue scenario");
 const types=[["A350-900",55,["A1"]],["A320neo",40,["A2","A3"]],["A321neo",45,["A1","A2"]],["A318",35,["A2","A3"]],["A380",65,["A1"]],["A320neo",40,["A2","A3"]]];
 const entries=["A1","A2","A3"],assigned=new Map(entries.map(e=>[e,0]));
 return Array.from({length:count},(_,i)=>{
  const [model,occupancySeconds,eligible]=types[i%types.length];
  const entry=[...eligible].sort((a,b)=>assigned.get(a)-assigned.get(b)||a.localeCompare(b))[0];assigned.set(entry,assigned.get(entry)+1);
  return {id:i+1,runway:"08L",entry,model,eligible:[...eligible],readyAt:Math.floor(i/3)*20,occupancySeconds};
 });
}
export function runQueueChecks(){
 return [6,24,100].map(count=>{
  const input=queueLabRequests(count),plan=planDepartureQueue(input),reverse=planDepartureQueue([...input].reverse()),end=Math.max(...plan.map(r=>r.end));
  const nonoverlap=plan.every((r,i)=>i===0||r.start>=plan[i-1].end+10);
  const fifo=plan.every((r,i)=>i===0||r.readyAt>=plan[i-1].readyAt);
  const eligible=plan.every(r=>r.eligible.includes(r.entry)&&r.start>=r.readyAt);
  const replay=JSON.stringify(plan)===JSON.stringify(reverse);
  const complete=departureQueueFrame(plan,end).departed===count;
  let violations=0;for(const r of plan)for(const at of [r.readyAt,r.start,r.end])violations+=departureQueueFrame(plan,at).violations;
  return {count,nonoverlap,fifo,eligible,replay,complete,violations,maxWait:Math.max(...plan.map(r=>r.waitSeconds)),passed:nonoverlap&&fifo&&eligible&&replay&&complete&&violations===0};
 });
}
