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

// Reviewed EDDM south apron D3 lead-ins. These are existing mapped
// two-way dead-end taxiway edges, NOT synthetic connections. Treat the
// parking line and its spur as one access path so the pushback solver
// starts its branch search at the actual D3 junction. The stop is unchanged.
const munichD3Rows=[{"id":"way/499954315","label":"261","tip":4911285980,"junction":4911285982,"spur":"way/499954318"},{"id":"way/499954316","label":"262","tip":4911285981,"junction":4911285983,"spur":"way/499954319"},{"id":"way/499954317","label":"263","tip":4911285985,"junction":4911285984,"spur":"way/499954320"},{"id":"way/498297012","label":"341","tip":4897483392,"junction":4985391297,"spur":"way/367805466"},{"id":"way/498297013","label":"342","tip":4897483391,"junction":4985391298,"spur":"way/367805467"},{"id":"way/498297014","label":"343","tip":4897483390,"junction":4985391299,"spur":"way/367805468"},{"id":"way/498297015","label":"344","tip":4897483389,"junction":4985391300,"spur":"way/367805469"},{"id":"way/498297016","label":"345","tip":4897483388,"junction":4985391301,"spur":"way/367805470"},{"id":"way/498297017","label":"346","tip":4897483387,"junction":4898021405,"spur":"way/367805472"},{"id":"way/498297018","label":"347","tip":4897483386,"junction":4898021406,"spur":"way/367805473"},{"id":"way/498355467","label":"348","tip":4897483393,"junction":4897483399,"spur":"way/498297019"},{"id":"way/498297021","label":"349","tip":4897483397,"junction":4897483395,"spur":"way/498355463"}];
const munichD3ById=new Map(munichD3Rows.map(r=>[r.id,r]));
const near=(a,b)=>a&&b&&Math.hypot((a.lat-b.lat)*110574,(a.lng-b.lng)*111320*Math.cos(a.lat*Math.PI/180))<.2;
export function munichD3Access(data,stand,airportCode=data?.icao||data?.code){
 if(String(airportCode).toUpperCase()!=="EDDM"||!stand?.position||!stand.accessPath?.length||stand.driveThrough)return stand;
 const rule=munichD3ById.get(stand.id);
 if(!rule||stand.label!==rule.label)return stand;
 const graph=data.graph,feature=data.features.find(f=>f.id===rule.id&&f.ref===rule.label&&f.kind==="parking_position");
 if(!feature||!feature.nodeIds?.includes(rule.tip)||!graph?.nodes?.[rule.tip]||!graph.nodes[rule.junction])return stand;
 const spur=graph.edges.filter(e=>["taxiway","taxilane"].includes(e.kind)&&(e.from===rule.tip||e.to===rule.tip));
 if(spur.length!==1||spur[0].wayId!==rule.spur||![spur[0].from,spur[0].to].includes(rule.junction)||!["","no","0","false"].includes(String(spur[0].oneway||"").toLowerCase()))return stand;
 const trunk=graph.edges.filter(e=>["taxiway","taxilane"].includes(e.kind)&&(e.from===rule.junction||e.to===rule.junction)&&e.wayId!==rule.spur);
 if(!trunk.some(e=>e.ref==="D3")||trunk.length<2)return stand;
 const tip={lat:graph.nodes[rule.tip].lat,lng:graph.nodes[rule.tip].lon},junction={lat:graph.nodes[rule.junction].lat,lng:graph.nodes[rule.junction].lon};
 if(stand.nodeId===rule.junction&&near(stand.accessPath.at(-1),junction))return stand;
 if(stand.nodeId!==rule.tip||!near(stand.accessPath.at(-1),tip))return stand;
 const stop=stand.position,accessPath=[...stand.accessPath,junction];
 if(!near(accessPath[0],stop)||accessPath.length>200)return stand;
 return {...stand,nodeId:rule.junction,accessPath};
}
export function isMunichD3Stand(data,stand){
 return String(data?.icao||data?.code||"").toUpperCase()==="EDDM"&&munichD3ById.get(stand?.id)?.label===stand?.label&&stand?.nodeId===munichD3ById.get(stand?.id)?.junction;
}
