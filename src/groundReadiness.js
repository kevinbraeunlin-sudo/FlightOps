// Cached geometry is not proof of a usable taxi route. Shared OSM nodes only.
export function groundReadiness(data){
 const edges=data?.graph?.edges||[],positions=data?.graph?.positions||[],features=data?.features||[];
 const taxi=edges.filter(e=>["taxiway","taxilane"].includes(e.kind)),runway=edges.filter(e=>e.kind==="runway");
 const adj=new Map(),add=(a,b)=>{if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);};
 for(const e of taxi){const d=String(e.oneway||"").toLowerCase();if(!["","no","0","false","yes","1","true","-1"].includes(d))continue;if(d!=="-1")add(e.from,e.to);if(!["yes","1","true"].includes(d))add(e.to,e.from);}
 const runwayNodes=new Set(runway.flatMap(e=>[e.from,e.to])),reverse=new Map();
 for(const [a,bs] of adj)for(const b of bs){if(!reverse.has(b))reverse.set(b,[]);reverse.get(b).push(a);}
 const walk=graph=>{const seen=new Set(runwayNodes),q=[...seen];for(let i=0;i<q.length;i++)for(const n of graph.get(q[i])||[])if(!seen.has(n)){seen.add(n);q.push(n);}return seen;};
 const inbound=walk(adj),outbound=walk(reverse),standIds=new Set(features.filter(f=>f.kind==="parking_position").map(f=>f.id));
 const usable=positions.filter(p=>standIds.has(p.featureId)&&p.connectedNodeIds?.some(n=>adj.has(n)&&inbound.has(n))&&p.connectedNodeIds?.some(n=>reverse.has(n)&&outbound.has(n))).length;
 return {usable:usable>0&&taxi.length>0&&runway.length>0,connectedStands:usable,stands:standIds.size};
}
