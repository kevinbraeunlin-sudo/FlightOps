// A cold browser session must hydrate local operations inputs before replay.
export function dispatchAirports(profile){
 const p=profile;
 if(!p)return [];
 return [...new Map([p.homebase,...(p.runtimeAirports||[]),...(p.fleet||[]).map(a=>a.location),...(p.dispatch?.tails||[]).map(t=>t.location),...(p.routes||[]).filter(r=>r.enabled).flatMap(r=>[r.origin,r.destination])].filter(Boolean).map(a=>[a.id,a])).values()];
}
export function createLocalDispatchLoader({ready,load}){
 const pending=new Map();
 function one(airport,refresh=false){
  if(pending.has(airport.id))return pending.get(airport.id);
  if(!refresh&&ready(airport))return Promise.resolve();
  const task=Promise.resolve().then(()=>load(airport)).finally(()=>pending.delete(airport.id));
  pending.set(airport.id,task);return task;
 }
 async function ensure(airports){
  const queue=[...new Map(airports.filter(Boolean).map(a=>[a.id,a])).values()];
  await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{while(queue.length)await one(queue.shift());}));
  if(!airports.every(ready))throw Error("Local airport data not ready");
 }
 return {one,ensure,ready:airports=>airports.every(ready)};
}
