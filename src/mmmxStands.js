import manifest from "./reference-data/MMMX-lead-ins.json" with {type:"json"};
const dist=(a,b)=>a&&b?Math.hypot((a.lat-b.lat)*110574,(a.lon-b.lon)*111320*Math.cos(a.lat*Math.PI/180)):Infinity;
const same=(a,b)=>dist(a,b)<.25,cache=new WeakMap(),capacities=new Map(manifest.capacities.map(c=>[c.id,c]));
// Only exact mapped, unnamed lead-in segments are accepted. Preserve the
// physical stop and all original taxi graph edges. No proximity-based snaps.
export function repairMexicoStands(data,code){
 if(!data||String(code).toUpperCase()!=="MMMX"||!data.graph?.nodes||data.mmmxLeadInRevision===1)return data;
 if(cache.has(data))return cache.get(data);
 const g=data.graph,features=new Map(data.features.map(f=>[f.id,f])),fixed=new Map(),connectors=new Set();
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
   if(!w||w.kind!=="parking_position"||w.area||w.ref||w.name||w.nodeIds.length!==w.geometry.length){ok=false;break;}
   const j=w.nodeIds.findIndex((x,k)=>x===a&&(w.nodeIds[k-1]===b||w.nodeIds[k+1]===b));
   if(j<0||!same(path.at(-1),w.geometry[j])){ok=false;break;}
   const k=w.nodeIds[j+1]===b?j+1:j-1;
   path.push(w.geometry[k]);used.push(w.id);
   if(i<r.nodes.length-1&&g.nodes[b]){ok=false;break;}
  }
  const join=r.nodes.at(-1),point=g.nodes[join];
  const length=path.slice(1).reduce((sum,p,i)=>sum+dist(p,path[i]),0);
  if(!ok||!taxiNodes.has(join)||!same(point,r.join)||!same(path.at(-1),point)||length<8||length>200||path.length>200||dist(path[0],point)<8)continue;
  fixed.set(f.id,{...f,simulationPushback:{nodeId:join,path},simulationLeadInSource:"MMMX shared mapped parking lines"});
  used.forEach(id=>connectors.add(id));
 }
 const result={...data,mmmxLeadInRevision:1,features:data.features.map(f=>fixed.get(f.id)||(connectors.has(f.id)?{...f,simulationConnectorOnly:true}:f)),graph:{...g,positions:g.positions.map(p=>fixed.has(p.featureId)?{...p,connectedNodeIds:[fixed.get(p.featureId).simulationPushback.nodeId]}:p)}};
 cache.set(data,result);return result;
}
export function mexicoStandCapacity(airport,feature){
 if(String(airport).toUpperCase()!=="MMMX")return null;
 const c=capacities.get(feature.id);
 if(!c||feature.ref!==c.ref||!feature.geometry.some(p=>same(p,c.stop)))return null;
 return {code:c.code,source:c.source,sourceType:"scenery-reference"};
}
