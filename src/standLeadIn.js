// A named parking node may be the stop at the dead end of an existing
// mapped taxilane (EDDB). Never infer a connection by distance.
export function parkingSpurIndex(data){
 const adj=new Map(),stops=new Set((data.features||[]).filter(f=>f.kind==="parking_position"&&f.nodeIds?.length===1).map(f=>f.nodeIds[0]));
 for(const e of data.graph?.edges||[]){for(const [from,to] of [[e.from,e.to],[e.to,e.from]]){if(!adj.has(from))adj.set(from,[]);adj.get(from).push({from,to,edge:e});}}
 return {adj,stops};
}
export function mappedParkingSpur(data,f,index){
 if(f.kind!=="parking_position"||!f.id.startsWith("node/")||f.nodeIds?.length!==1||!String(f.ref||f.name||"").trim())return null;
 const {adj,stops}=index,first=f.nodeIds[0],nodes=data.graph?.nodes||{};
 if(!nodes[first]||adj.get(first)?.length!==1)return null;
 const path=[first],used=new Set();let length=0;
 for(let i=0;i<199;i++){
  const cur=path.at(-1),all=adj.get(cur)||[],next=all.filter(x=>x.to!==path.at(-2));
  if(i>0&&(all.length>=3||next.length===1&&next[0].edge.kind==="taxiway")){
   if(stops.has(cur)||length<8||length>200||!next.some(x=>["taxiway","taxilane"].includes(x.edge.kind)))return null;
   return {nodeId:cur,accessPath:path.map(id=>({lat:nodes[id].lat,lng:nodes[id].lon})),used};
  }
  if(next.length!==1||i>0&&stops.has(cur))return null;
  const {to,edge}=next[0];if(edge.kind!=="taxilane"||!["","no","0","false"].includes(String(edge.oneway||"").toLowerCase())||!nodes[to]||path.includes(to)||!Number.isFinite(edge.lengthM)||edge.lengthM<=0)return null;
  length+=edge.lengthM;if(length>200)return null;path.push(to);used.add(edge);
 }
 return null;
}
export function standRoutingSource(data,stand,direction="departure"){
 if(direction==="arrival"&&stand?.driveThrough)stand={...stand,nodeId:stand.arrivalNodeId,accessPath:stand.arrivalAccessPath};
 if(!stand?.nodeId||!data.graph?.nodes?.[stand.nodeId])return data;
 const last=stand.accessPath?.at(-1),n=data.graph.nodes[stand.nodeId];
 if(last&&Math.hypot((last.lat-n.lat)*110574,(last.lng-n.lon)*111320*Math.cos(n.lat*Math.PI/180))>.2)return data;
 return {...data,graph:{...data.graph,positions:data.graph.positions.map(p=>p.featureId===stand.id?{...p,connectedNodeIds:last?[stand.nodeId]:p.connectedNodeIds.filter(id=>id===stand.nodeId)}:p)}};
}
