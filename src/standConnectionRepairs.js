import {repairMexicoStands} from "./mmmxStands.js";
import {repairStuttgartRunway} from "./eddsRunwayEntry.js";
import {finishFrankfurtStands} from "./eddfFinalStands.js";
// Explicit, airport-scoped simulation repair. Original OSM data remains unchanged.
import manifest from "./reference-data/EDDF-lead-ins.json" with {type:"json"};
const xy=(p,o)=>[(p.lon-o.lon)*111320*Math.cos(o.lat*Math.PI/180),(p.lat-o.lat)*110574];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dist=(a,b)=>Math.hypot(...xy(a,b));
const key=(a,b)=>Number(a)<Number(b)?a+":"+b:b+":"+a;
const cache=new WeakMap();
export function repairStandConnections(data,airportCode=data?.icao||data?.code){
 data=repairMexicoStands(repairStuttgartRunway(data,airportCode),airportCode);
 if(!data||String(airportCode).toUpperCase()!=="EDDF"||!data.graph?.nodes||data.standConnectionRevision===5)return data;
 if(cache.has(data))return cache.get(data);
 const nodes={...data.graph.nodes},features=new Map(data.features.map(f=>[f.id,f])),byEdge=new Map(),fixed=new Map(),used=new Set();
 const edges=data.graph.edges,oldAliases=data.graph.edgeAliases||{};
 function findEdge(rule){const chain=oldAliases[rule.from+":"+rule.to]||[rule.from,rule.to];return edges.filter(e=>e.wayId===rule.wayId&&["taxiway","taxilane"].includes(e.kind)&&chain.some((n,i)=>i>0&&e.from===chain[i-1]&&e.to===n));}
 function joinFor(rule,a,b){
  if(rule.node!=null)return nodes[rule.node]&&dist(a,nodes[rule.node])<.2?{id:rule.node,point:nodes[rule.node]}:null;
  const backwards=xy(b,a),len=Math.hypot(...backwards);if(len<.1)return null;const u=backwards.map(x=>-x/len);
  for(const e of findEdge(rule)){const c=nodes[e.from],d=nodes[e.to];if(!c||!d)continue;const v=xy(c,a),w=xy(d,a).map((x,i)=>x-v[i]),den=cross(u,w);if(Math.abs(den)<.01||Math.abs(den)/Math.hypot(...w)<Math.sin(25*Math.PI/180))continue;
   const t=cross(v,w)/den,k=cross(v,u)/den;if(t<.05||t>rule.maxGapM||k<-.00001||k>1.00001)continue;
   const join={lat:c.lat+(d.lat-c.lat)*k,lon:c.lon+(d.lon-c.lon)*k};
   if(dist(join,c)<.25)return {id:e.from,point:c};if(dist(join,d)<.25)return {id:e.to,point:d};
   const group=byEdge.get(e)||[],near=group.find(g=>dist(g.join,join)<.25);if(near)return {id:near.id,point:near.join};
   if(nodes[rule.joinNode]||used.has(rule.joinNode))continue;
   group.push({k,join,id:rule.joinNode});byEdge.set(e,group);used.add(rule.joinNode);nodes[rule.joinNode]=join;return {id:rule.joinNode,point:join,t};
  }return null;
 }
 // EDDF A26/A28: composite parking lead-ins from the published OSM ways.
 // Both have multiple differently shaped guide lines, not additional parking
 // positions. Use the southern stop and exact shared node of each branch.
 // A26 continuation is a reviewed 9m axial gap. A28 endpoint is ~1m from
 // N7; snap just that endpoint to the identified mapped edge, not the stop.
 const composite=[
  {ref:"A26",id:"way/1081872070",branch:"way/640136479",shared:5247687480,stop:5247687473,endpoint:8962692776,from:5247687491,to:4899607820,joinNode:8001081872070,point:{lat:50.0454745,lon:8.5645215},stopPoint:{lat:50.0446691,lon:8.5654394},maxGapM:12},
  {ref:"A28",id:"way/542816768",branch:"way/1081872068",shared:9915376766,stop:5247687470,endpoint:9915372102,from:5247687492,to:5247687491,joinNode:8000542816768,point:{lat:50.0454001,lon:8.564345},stopPoint:{lat:50.0445456,lon:8.5649076},snap:true,maxGapM:2}
 ];
 for(const r of composite){
  const f=features.get(r.id),b=features.get(r.branch),i=f?.nodeIds?.indexOf(r.shared),j=b?.nodeIds?.indexOf(r.shared);
  if(!f||!b||f.ref!==r.ref||b.ref!==r.ref||f.kind!=="parking_position"||b.kind!=="parking_position"||f.simulationPushback||i<0||j<0||f.nodeIds.at(-1)!==r.stop||f.geometry.length!==f.nodeIds.length||b.geometry.length!==b.nodeIds.length||dist(f.geometry.at(-1),r.stopPoint)>.25||dist(f.geometry[i],b.geometry[j])>.25)continue;
  const branchIds=j===0?b.nodeIds:b.nodeIds.slice().reverse(),branchPts=j===0?b.geometry:b.geometry.slice().reverse();
  if(branchIds[0]!==r.shared||branchIds.at(-1)!==r.endpoint||dist(branchPts.at(-1),r.point)>.25)continue;
  const ids=[...f.nodeIds.slice(i).reverse(),...branchIds.slice(1)],path=[...f.geometry.slice(i).reverse(),...branchPts.slice(1)],a=path.at(-1),rule={...r,wayId:"way/138011584"};
  let join=null;
  if(!r.snap)join=joinFor(rule,a,path.at(-2));
  else for(const e of findEdge(rule)){
   const c=nodes[e.from],d=nodes[e.to];if(!c||!d)continue;
   const v=xy(c,a),w=xy(d,a).map((x,i)=>x-v[i]),k=-(v[0]*w[0]+v[1]*w[1])/(w[0]**2+w[1]**2);
   if(!(k>0&&k<1))continue;
   const q={lat:c.lat+(d.lat-c.lat)*k,lon:c.lon+(d.lon-c.lon)*k},gap=dist(a,q);
   if(gap>r.maxGapM||nodes[r.joinNode]||used.has(r.joinNode))continue;
   if(dist(q,c)<.25){join={id:e.from,point:c,t:gap};break;}
   if(dist(q,d)<.25){join={id:e.to,point:d,t:gap};break;}
   const group=byEdge.get(e)||[],near=group.find(g=>dist(g.join,q)<.25);
   if(near){join={id:near.id,point:near.join,t:gap};break;}
   group.push({k,join:q,id:r.joinNode});byEdge.set(e,group);used.add(r.joinNode);nodes[r.joinNode]=q;join={id:r.joinNode,point:q,t:gap};break;
  }
  if(!join)continue;
  const geometry=[...path.slice(0,-1),...(r.snap?[]:[a]),join.point],nodeIds=[...ids.slice(0,-1),...(r.snap?[]:[ids.at(-1)]),join.id];
  fixed.set(f.id,{...f,geometry,nodeIds,simulationLeadInGapM:join.t??0,simulationPushback:{nodeId:join.id,path:geometry}});
 }
 for(const rule of manifest.rows){
  const f=features.get(rule.featureId);
  if(!f||f.ref!==rule.ref||f.kind!=="parking_position"||f.area||f.geometry.length<2||f.nodeIds.length!==f.geometry.length||f.nodeIds.some(n=>nodes[n]))continue;
  const path=rule.end==="first"?f.geometry.slice().reverse():f.geometry.slice(),ids=rule.end==="first"?f.nodeIds.slice().reverse():f.nodeIds.slice();
  const a=path.at(-1),b=path.at(-2);
  if(dist(a,rule.endpoint)>.5||dist(path[0],rule.stop)>.5)continue;
  const join=joinFor(rule,a,b);if(!join)continue;
  const length=path.slice(1).reduce((s,p,i)=>s+dist(p,path[i]),0)+(join.t||0);
  if(length<8||length>200||dist(path[0],join.point)<8)continue;
  fixed.set(f.id,{...f,geometry:[...path.slice(0,-1),join.point],nodeIds:[...ids.slice(0,-1),join.id],simulationLeadInGapM:join.t??0});
 }
 // Through stands retain the original parking stop and separate access paths.
 // The selected V106–130 axial continuations are explicit simulator estimates.
 for(const rule of manifest.through||[]){
  const f=features.get(rule.featureId);if(!f||f.simulationThrough||f.ref!==rule.ref||f.kind!=="parking_position"||f.area||f.geometry.length!==rule.geometry.length||f.geometry.some((p,i)=>dist(p,rule.geometry[i])>.5))continue;
  const pts=f.geometry,first=joinFor(rule.first,pts[0],pts[1]),last=joinFor(rule.last,pts.at(-1),pts.at(-2));
  if(!first||!last||first.id===last.id)continue;
  const stop=pts[rule.stopIndex],left=[stop,...pts.slice(0,rule.stopIndex).reverse()],right=[stop,...pts.slice(rule.stopIndex+1)];
  if(dist(left.at(-1),first.point)>.05)left.push(first.point);
  if(dist(right.at(-1),last.point)>.05)right.push(last.point);
  const entry=rule.reverse?last:first,exit=rule.reverse?first:last,arrival=rule.reverse?right:left,departure=rule.reverse?left:right;
  if(arrival.length<2||departure.length<2||dist(stop,entry.point)<8||dist(stop,exit.point)<8)continue;
  fixed.set(f.id,{...f,simulationThrough:{arrivalNodeId:entry.id,departureNodeId:exit.id,arrivalPath:arrival,departurePath:departure,provisional:rule.provisional===true}});
 }
 const aliases={},newEdges=[];
 for(const e of edges){
  const group=byEdge.get(e);if(!group){newEdges.push(e);continue;}
  const chain=[e.from,...group.sort((a,b)=>a.k-b.k).map(g=>g.id),e.to];
  aliases[e.from+":"+e.to]=chain;aliases[e.to+":"+e.from]=chain.slice().reverse();
  for(let i=1;i<chain.length;i++){const from=chain[i-1],to=chain[i];newEdges.push({...e,from,to,lengthM:dist(nodes[from],nodes[to])});}
 }
 for(const [id,chain] of Object.entries(oldAliases))aliases[id]=chain.flatMap((n,i)=>i===0?[n]:(aliases[chain[i-1]+":"+n]||[chain[i-1],n]).slice(1));
 const result={...data,standConnectionRevision:5,features:data.features.map(f=>fixed.get(f.id)||f),graph:{...data.graph,nodes,edges:newEdges,edgeAliases:aliases,positions:data.graph.positions.map(p=>{const f=fixed.get(p.featureId);return f?{...p,connectedNodeIds:f.simulationThrough?[f.simulationThrough.arrivalNodeId,f.simulationThrough.departureNodeId]:[f.nodeIds.at(-1)]}:p;})}};
 const completed=finishFrankfurtStands(result);cache.set(data,completed);return completed;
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
