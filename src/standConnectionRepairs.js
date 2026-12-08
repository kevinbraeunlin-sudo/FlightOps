// Explicit, airport-scoped simulation repair. Original OSM data remains unchanged.
import manifest from "./reference-data/EDDF-lead-ins.json" with {type:"json"};
const xy=(p,o)=>[(p.lon-o.lon)*111320*Math.cos(o.lat*Math.PI/180),(p.lat-o.lat)*110574];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dist=(a,b)=>Math.hypot(...xy(a,b));
const key=(a,b)=>Number(a)<Number(b)?a+":"+b:b+":"+a;
const cache=new WeakMap();
export function repairStandConnections(data,airportCode=data?.icao||data?.code){
 if(!data||String(airportCode).toUpperCase()!=="EDDF"||!data.graph?.nodes||data.standConnectionRevision===1)return data;
 if(cache.has(data))return cache.get(data);
 const nodes={...data.graph.nodes},features=new Map(data.features.map(f=>[f.id,f])),byEdge=new Map(),fixed=new Map(),used=new Set();
 const edges=data.graph.edges;
 for(const rule of manifest.rows){
  const f=features.get(rule.featureId),e=edges.find(e=>e.wayId===rule.wayId&&e.from===rule.from&&e.to===rule.to&&["taxiway","taxilane"].includes(e.kind));
  if(!f||f.ref!==rule.ref||f.kind!=="parking_position"||f.area||f.geometry.length<2||f.nodeIds.length!==f.geometry.length||f.nodeIds.some(n=>nodes[n])||!e||nodes[rule.joinNode]||used.has(rule.joinNode))continue;
  const path=rule.end==="first"?f.geometry.slice().reverse():f.geometry.slice(),ids=rule.end==="first"?f.nodeIds.slice().reverse():f.nodeIds.slice();
  const a=path.at(-1),b=path.at(-2),c=nodes[e.from],d=nodes[e.to];
  if(!c||!d||dist(a,rule.endpoint)>.5||dist(path[0],rule.stop)>.5)continue;
  const backwards=xy(b,a),len=Math.hypot(...backwards),u=backwards.map(x=>-x/len),v=xy(c,a),w=xy(d,a).map((x,i)=>x-v[i]),den=cross(u,w);
  if(len<.1||Math.abs(den)<.01||Math.abs(den)/Math.hypot(...w)<Math.sin(25*Math.PI/180))continue;
  const t=cross(v,w)/den,k=cross(v,u)/den;
  if(t<.05||t>rule.maxGapM||k<.001||k>.999)continue;
  const join={lat:c.lat+(d.lat-c.lat)*k,lon:c.lon+(d.lon-c.lon)*k};
  const length=path.slice(1).reduce((s,p,i)=>s+dist(p,path[i]),0)+t;
  if(length<8||length>200||dist(path[0],join)<8)continue;
  const group=byEdge.get(e)||[];
  if(group.some(g=>dist(g.join,join)<.25))continue;
  group.push({k,join,id:rule.joinNode});byEdge.set(e,group);used.add(rule.joinNode);nodes[rule.joinNode]=join;
  fixed.set(f.id,{...f,geometry:[...path.slice(0,-1),join],nodeIds:[...ids.slice(0,-1),rule.joinNode],simulationLeadInGapM:t});
 }
 const aliases={},newEdges=[];
 for(const e of edges){
  const group=byEdge.get(e);if(!group){newEdges.push(e);continue;}
  const chain=[e.from,...group.sort((a,b)=>a.k-b.k).map(g=>g.id),e.to];
  aliases[e.from+":"+e.to]=chain;aliases[e.to+":"+e.from]=chain.slice().reverse();
  for(let i=1;i<chain.length;i++){const from=chain[i-1],to=chain[i];newEdges.push({...e,from,to,lengthM:dist(nodes[from],nodes[to])});}
 }
 const result={...data,standConnectionRevision:1,features:data.features.map(f=>fixed.get(f.id)||f),graph:{...data.graph,nodes,edges:newEdges,edgeAliases:aliases,positions:data.graph.positions.map(p=>fixed.has(p.featureId)?{...p,connectedNodeIds:[fixed.get(p.featureId).nodeIds.at(-1)]}:p)}};
 cache.set(data,result);return result;
}
// Expand the old unsplit edge into its exact same-way child edges. Do not
// mutate historic flight geometry or original programmed preferences.
export function expandDirectedEdges(edges,data){
 const aliases=data?.graph?.edgeAliases;
 return aliases?(edges||[]).flatMap(e=>{const ns=aliases[e];return ns?ns.slice(1).map((n,i)=>ns[i]+":"+n):[e];}):(edges||[]);
}
export function expandUndirectedEdges(edges,data){
 if(!data?.graph?.edgeAliases)return edges||[];
 return [...new Set(expandDirectedEdges(edges,data).map(e=>key(...e.split(":"))))];
}
export function expandProgrammedEdges(edges,data){
 const aliases=data?.graph?.edgeAliases;
 if(!aliases)return edges;
 return edges.flatMap(e=>{const ns=aliases[e.from+":"+e.to];return ns?ns.slice(1).map((n,i)=>({from:ns[i],to:n,wayId:e.wayId})):[e];});
}
