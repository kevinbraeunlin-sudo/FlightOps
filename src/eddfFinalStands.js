// Owner-confirmed EDDF exceptions. Exact OSM feature IDs and shared node IDs
// are used, not proximity snapping. Simulation classification, not an AIP.
const LANES=[
 ["way/207722901",456072719,2179759853],
 ["way/225467938",2342401023,2179759853],
 ["way/280261062",2844048602,2844047398],
 ["way/497996289",2179759853,4894858521],
 ["way/497996292",4894858536,2179759853],
 ["way/497996291",4894858530,4894858526]
];
const B=[
 {id:"way/497996288",ref:"B 42",stop:4894858419,join:4894858521},
 {id:"way/497996293",ref:"B23",stop:4894858537,join:4894858536}
];
const V=[
 {id:"way/542816771",ref:"V143",path:"way/640136476",stop:6030683824,join:8962585820},
 {id:"way/542816770",ref:"V144",path:"way/640136477",stop:6030683831,join:8962585821}
];
const dist=(a,b)=>Math.hypot((a.lat-b.lat)*110574,(a.lon-b.lon)*111320*Math.cos((a.lat+b.lat)*Math.PI/360));
export const eddfPushbackV=label=>/^V\s*14[34]$/i.test(label||"");
export function finishFrankfurtStands(data){
 const features=new Map(data.features.map(f=>[f.id,f])),nodes={...data.graph.nodes},edges=[...data.graph.edges],positions=new Map(data.graph.positions.map(p=>[p.featureId,p])),changed=new Map();
 // Reclassify the connected N4 apron network and its mapped stand branches.
 // All parts must agree with the reviewed endpoint fingerprints. Never link
 // across a gap, and never allow a parking dead-end as a runway shortcut.
 const reviewed=LANES.map(([id,a,b])=>features.get(id)?.nodeIds?.[0]===a&&features.get(id)?.nodeIds?.at(-1)===b?features.get(id):null);
 if(reviewed.every(f=>f&&["parking_position","taxilane"].includes(f.kind)&&!f.area&&f.geometry.length===f.nodeIds.length)){
  const pending=new Map();let valid=true;
  for(const f of reviewed)for(let i=0;i<f.nodeIds.length;i++){const id=f.nodeIds[i],p=f.geometry[i],q=nodes[id]||pending.get(id);if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||q&&dist(p,q)>.25){valid=false;break;}pending.set(id,p);}
  if(valid){
   for(const [id,p] of pending)nodes[id]=p;
   for(const f of reviewed){changed.set(f.id,{...f,kind:"taxilane",simulationReclassified:true});positions.delete(f.id);
    for(let i=1;i<f.nodeIds.length;i++){const from=f.nodeIds[i-1],to=f.nodeIds[i],lengthM=dist(nodes[from],nodes[to]);if(lengthM>.01&&!edges.some(e=>e.wayId===f.id&&e.from===from&&e.to===to))edges.push({from,to,lengthM,kind:"taxilane",wayId:f.id,ref:f.ref,oneway:f.oneway});}
   }
   for(const r of B){const f=features.get(r.id),i=f?.nodeIds?.indexOf(r.stop),j=f?.nodeIds?.indexOf(r.join);
    if(!f||f.ref!==r.ref||i<0||j<0||!nodes[r.join]||dist(f.geometry[j],nodes[r.join])>.25)continue;
    const path=(i>j?f.geometry.slice(j,i+1).reverse():f.geometry.slice(i,j+1));
    if(path.length<2||dist(path[0],path.at(-1))<8)continue;
    changed.set(f.id,{...f,simulationPushback:{nodeId:r.join,path}});positions.set(f.id,{featureId:f.id,connectedNodeIds:[r.join]});
   }
  }
 }
 for(const r of V){
  const f=features.get(r.id),p=features.get(r.path);
  if(!f||f.ref!==r.ref)continue;
  // Remove obsolete provisional through access even from an already repaired
  // revision-3 cache. Retain the stable feature ID and original stop location.
  const {simulationThrough,...base}=f;changed.set(f.id,base);positions.set(f.id,{featureId:f.id,connectedNodeIds:[]});
  if(!p||p.ref!==r.ref||p.nodeIds[0]!==r.stop||p.nodeIds.at(-1)!==r.join||!nodes[r.join]||dist(p.geometry.at(-1),nodes[r.join])>.25)continue;
  const stopIndex=f.nodeIds.indexOf(r.stop);if(stopIndex<0||dist(f.geometry[stopIndex],p.geometry[0])>.25)continue;
  changed.set(f.id,{...base,simulationPushback:{nodeId:r.join,path:p.geometry}});
  positions.set(f.id,{featureId:f.id,connectedNodeIds:[r.join]});
 }
 return {...data,features:data.features.map(f=>changed.get(f.id)||f),graph:{...data.graph,nodes,edges,positions:[...positions.values()]}};
}
