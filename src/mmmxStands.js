import manifest from "./reference-data/MMMX-lead-ins.json" with {type:"json"};
const dist=(a,b)=>a&&b?Math.hypot((a.lat-b.lat)*110574,(a.lon-b.lon)*111320*Math.cos(a.lat*Math.PI/180)):Infinity;
const same=(a,b)=>dist(a,b)<.25,cache=new WeakMap(),capacities=new Map(manifest.capacities.map(c=>[c.id,c]));
// Only exact mapped, unnamed lead-in segments are accepted. Preserve the
// physical stop and all original taxi graph edges. No proximity-based snaps.
export function repairMexicoStands(data,code){
 if(!data||String(code).toUpperCase()!=="MMMX"||!data.graph?.nodes||data.mmmxLeadInRevision===3)return data;
 if(cache.has(data))return cache.get(data);
 const g=data.graph,features=new Map(data.features.map(f=>[f.id,f])),fixed=new Map(),connectors=new Set(),owners=new Map();
 const own=(way,id)=>{if(!owners.has(way))owners.set(way,new Set());owners.get(way).add(id);};
 const taxiNodes=new Set(g.edges.filter(e=>["taxiway","taxilane"].includes(e.kind)).flatMap(e=>[e.from,e.to]));
 for(const r of manifest.rows){
  const f=features.get(r.id),ids=f?.nodeIds;
  if(!f||f.ref!==r.ref||f.kind!=="parking_position"||f.area||ids?.length!==f.geometry.length||ids.length<2||ids.some(n=>g.nodes[n]))continue;
  const n=ids.length,forward=ids.every((x,i)=>x===r.nodes[i]),reverse=ids.every((x,i)=>x===r.nodes[n-i-1]);
  if(forward===reverse)continue;
  const path=forward?[...f.geometry]:[...f.geometry].reverse();
  if(!same(path[0],r.stop)||r.ways.length!==r.nodes.length-n)continue;
  let ok=true;const used=[];
  for(let i=n;i<r.nodes.length;i++){
   const w=features.get(r.ways[i-n]),a=r.nodes[i-1],b=r.nodes[i];
   if(!w||w.kind!=="parking_position"||w.area||w.name||w.ref&&!(r.sharedNamedWays||[]).includes(w.id)||w.nodeIds.length!==w.geometry.length){ok=false;break;}
   const j=w.nodeIds.findIndex((x,k)=>x===a&&(w.nodeIds[k-1]===b||w.nodeIds[k+1]===b));
   if(j<0||!same(path.at(-1),w.geometry[j])){ok=false;break;}
   const k=w.nodeIds[j+1]===b?j+1:j-1;
   path.push(w.geometry[k]);if(!w.ref&&!w.name)used.push(w.id);
   if(i<r.nodes.length-1&&g.nodes[b]){ok=false;break;}
  }
  const join=r.nodes.at(-1),point=g.nodes[join];
  const length=path.slice(1).reduce((sum,p,i)=>sum+dist(p,path[i]),0);
  if(!ok||!taxiNodes.has(join)||!same(point,r.join)||!same(path.at(-1),point)||length<8||length>Math.min(220,r.maxLengthM??200)||path.length>200||dist(path[0],point)<8)continue;
  fixed.set(f.id,{...f,simulationPushback:{nodeId:join,path},simulationAlternateLeadIns:[],simulationLeadInSource:"MMMX shared mapped parking lines"});
  used.forEach(id=>{connectors.add(id);own(id,f.id);});
 }
 // Explicit alternate approaches to the same physical stop. For a branch
 // inside the labelled way (35A), retain only the portion up to that node.
 for(const r of manifest.alternatives||[]){
  const f=fixed.get(r.id),original=features.get(r.id);
  if(!f||!original||original.ref!==r.ref)continue;
  const forward=same(original.geometry[0],f.simulationPushback.path[0])&&same(original.geometry[1],f.simulationPushback.path[1]),reverse=same(original.geometry.at(-1),f.simulationPushback.path[0])&&same(original.geometry.at(-2),f.simulationPushback.path[1]);
  if(forward===reverse)continue;
  const ids=forward?original.nodeIds:original.nodeIds.slice().reverse(),n=ids.indexOf(r.branchNode)+1;
  if(n<2||!ids.slice(0,n).every((x,i)=>x===r.nodes[i])||r.ways.length!==r.nodes.length-n)continue;
  const path=(forward?original.geometry:original.geometry.slice().reverse()).slice(0,n);
  if(!same(path[0],r.stop))continue;
  let ok=true;const used=[];
  for(let i=n;i<r.nodes.length;i++){
   const w=features.get(r.ways[i-n]),a=r.nodes[i-1],b=r.nodes[i];
   if(!w||w.kind!=="parking_position"||w.area||w.ref||w.name||w.nodeIds.length!==w.geometry.length){ok=false;break;}
   const j=w.nodeIds.findIndex((x,k)=>x===a&&(w.nodeIds[k-1]===b||w.nodeIds[k+1]===b));
   if(j<0||!same(path.at(-1),w.geometry[j])){ok=false;break;}
   path.push(w.geometry[w.nodeIds[j+1]===b?j+1:j-1]);used.push(w.id);
   if(i<r.nodes.length-1&&g.nodes[b]){ok=false;break;}
  }
  const join=r.nodes.at(-1),point=g.nodes[join],length=path.slice(1).reduce((sum,p,i)=>sum+dist(p,path[i]),0);
  if(!ok||!taxiNodes.has(join)||!same(point,r.join)||!same(path.at(-1),point)||length<8||length>200||path.length>200||dist(path[0],point)<8||!same(path[1],f.simulationPushback.path[1]))continue;
  const previous=f.simulationAlternateLeadIns||[];
  if(join===f.simulationPushback.nodeId||previous.some(p=>p.nodeId===join))continue;
  fixed.set(f.id,{...f,simulationAlternateLeadIns:[...previous,{nodeId:join,path}]});
  used.forEach(id=>{connectors.add(id);own(id,f.id);});
 }
 const result={...data,mmmxLeadInRevision:3,features:data.features.map(f=>fixed.get(f.id)||(connectors.has(f.id)?{...f,simulationConnectorOnly:true,simulationStandId:owners.get(f.id)?.size===1?[...owners.get(f.id)][0]:null}:f)),graph:{...g,positions:g.positions.map(p=>fixed.has(p.featureId)?{...p,connectedNodeIds:[fixed.get(p.featureId).simulationPushback.nodeId,...(fixed.get(p.featureId).simulationAlternateLeadIns||[]).map(x=>x.nodeId)]}:p)}};

 cache.set(data,result);return result;
}
export function mexicoStandCapacity(airport,feature){
 if(String(airport).toUpperCase()!=="MMMX")return null;
 const c=capacities.get(feature.id);
 if(!c||feature.ref!==c.ref||!feature.geometry.some(p=>same(p,c.stop)))return null;
 return {code:c.code,source:c.source,sourceType:"scenery-reference"};
}

// Keep the stand ID, stop and heading identical; a different lead-in is not
// a second parking position. Only return alternatives verified on this pack.
export function mexicoAlternateStands(data,stand){
 if(![2,3].includes(data?.mmmxLeadInRevision)||!stand?.position||!stand.accessPath?.length||!stand.requiresPushback)return [];
 const f=data.features.find(f=>f.id===stand.id&&f.simulationAlternateLeadIns?.length);
 if(!f)return [];
 const asPoint=p=>({lat:p.lat,lng:p.lon});
 const near=(a,b)=>a&&b&&same({lat:a.lat,lon:a.lng},b);
 if(!near(stand.position,f.simulationPushback.path[0])||!near(stand.accessPath[1],f.simulationPushback.path[1]))return [];
 const all=[f.simulationPushback,...f.simulationAlternateLeadIns];
 return all.filter(p=>p.nodeId!==stand.nodeId).map(p=>({...stand,nodeId:p.nodeId,accessPath:p.path.map(asPoint)}));
}
