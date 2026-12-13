// Actual stopped wait graph, shared by recovery and diagnostics. Ordinary
// queues terminating at a stationary aircraft or runway hold are not cycles.
export function stoppedWaitCycles(rows){
 const waits=new Map(rows.filter(r=>r.active&&r.stopped&&r.blocker!=null&&r.blocker!==r.id).map(r=>[r.id,r.blocker]));
 const done=new Set(),cycles=[];
 for(const id of [...waits.keys()].sort((a,b)=>a-b)){
  const chain=[],indices=new Map();let n=id;
  while(waits.has(n)&&!done.has(n)&&!indices.has(n)){indices.set(n,chain.length);chain.push(n);n=waits.get(n);}
  if(indices.has(n))cycles.push(chain.slice(indices.get(n)).sort((a,b)=>a-b));
  for(const x of chain)done.add(x);
 }
 return cycles.sort((a,b)=>a[0]-b[0]);
}
// Bound retries by actual unchanged geometry, not wall time or checkpoint
// boundaries. Persist only the latest failed pose signature per aircraft.
export function recoverySignature(cycle,vehicles){
 const ids=new Set(cycle);
 const members=vehicles.filter(v=>ids.has(v.id)),near=v=>members.some(a=>Math.abs(a.pose.lat-v.pose.lat)<.004&&Math.abs(a.pose.lng-v.pose.lng)<.006);
 return JSON.stringify(vehicles.filter(v=>ids.has(v.id)||near(v)).sort((a,b)=>a.id-b.id).map(v=>[v.id,v.modelId,Math.round(v.pose.lat*1e7),Math.round(v.pose.lng*1e7),Math.round(v.pose.heading*100),Number.isFinite(v.s)?Math.round(v.s*10):null,Number.isFinite(v.end)?Math.round(v.end*10):null,!!v.path?.reverse,!!v.towAttached,!!v.parked,!!v.towParkedClearance,Number.isFinite(v.v)?Math.round(v.v*100):null]));
}
