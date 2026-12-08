import {expandDirectedEdges} from "./standConnectionRepairs.js";
// Simulation-only prospective, direction-exclusive taxi corridors.
// A degree-two chain has no mapped branching escape. Treat partial traversals
// and uncertain geometry conservatively; never infer real pavement clearance.
import {groundPrimitives} from "./junctionReservations.js";
import {getAircraft} from "./aircraft.js";
const key=(a,b)=>Number(a)<Number(b)?a+":"+b:b+":"+a;
const rev=e=>e.split(":").reverse().join(":");
const point=n=>({lat:n.lat,lng:n.lon});
const valid=n=>Number.isFinite(n?.lat)&&Number.isFinite(n?.lon);
const graphCache=new WeakMap();
export function corridorIndex(data){
 if(!data?.graph?.nodes||!Array.isArray(data.graph.edges))return null;
 if(graphCache.has(data))return graphCache.get(data);
 const nodes=data.graph.nodes,adj=new Map(),edges=new Map();
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind)||!valid(nodes[e.from])||!valid(nodes[e.to])||e.from===e.to)continue;
  const a=String(e.from),b=String(e.to),k=key(a,b);
  edges.set(k,[point(nodes[a]),point(nodes[b])]);
  for(const [u,v] of [[a,b],[b,a]]){if(!adj.has(u))adj.set(u,new Set());adj.get(u).add(v);}
 }
 const byEdge=new Map(),seen=new Set();
 for(const start of [...adj.keys()].sort())if(adj.get(start).size!==2){
  for(const next of [...adj.get(start)].sort()){
   if(seen.has(key(start,next)))continue;
   const directed=[];let a=start,b=next;
   while(!seen.has(key(a,b))){
    seen.add(key(a,b));directed.push(a+":"+b);
    if(adj.get(b).size!==2)break;
    const c=[...adj.get(b)].find(n=>n!==a);a=b;b=c;
   }
   const id=directed.map(e=>key(...e.split(":"))).sort()[0];
   const group={id,directed,closed:directed.at(-1).split(":")[1]===start};
   for(const e of directed)byEdge.set(key(...e.split(":")),{group,forward:e});
  }
 }
 // Closed degree-two rings are left unindexed: old whole-route checks apply.
 const result={byEdge,edges};graphCache.set(data,result);return result;
}
const xy=(p,o)=>[((p.lng-o.lng+540)%360-180)*111195*Math.cos(o.lat*Math.PI/180),(p.lat-o.lat)*111195];
function nearEdge(points,a,b,r){
 const [dx,dy]=xy(b,a),len=Math.hypot(dx,dy);if(len<.01)return true;
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
 for(const p of points){const [x,y]=xy(p,a),u=(x*dx+y*dy)/len,v=(-x*dy+y*dx)/len;x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v);}
 return x1>=-r&&x0<=len+r&&y1>=-r&&y0<=r;
}
const cache=new WeakMap();
export function corridorWindows(g,data,arrival=false){
 if(!g?.taxiRoute?.directedEdges?.length||!Number.isFinite(g.durationMs)||g.durationMs<=0)return null;
 const idx=corridorIndex(data);if(!idx)return null;
 let byData=cache.get(g);if(!byData){byData=new WeakMap();cache.set(g,byData);}
 const prev=byData.get(data);if(prev&&prev.arrival===arrival)return prev.rows;
 const groups=new Map(),route=expandDirectedEdges(g.taxiRoute.directedEdges,data);
 for(const e of route){
  const k=key(...e.split(":")),entry=idx.byEdge.get(k);
  // Unmapped stand connectors and closed rings retain their own whole-time
  // edge locks rather than disabling refinement of every other mapped corridor.
  const {group,forward}=entry||{group:{id:"unknown:"+k,directed:[k],closed:true},forward:k};
  let row=groups.get(group.id);if(!row){row={group,edges:[],directions:new Set()};groups.set(group.id,row);}
  row.edges.push(e);row.directions.add(e===forward?1:-1);
 }
 let primitives=null;
 // Only complete through-traversals qualify for shortened occupancy windows.
 // Partial routes may end inside the chain, so retain their full interval.
 try{primitives=groundPrimitives(g,arrival);}catch{}
 const aircraft=getAircraft(g.modelId);
 const r=Number.isFinite(aircraft?.lengthM)&&Number.isFinite(aircraft?.wingspanM)?Math.hypot(aircraft.lengthM,aircraft.wingspanM)/2+12:null;
 const rows=[];
 for(const {group,edges,directions} of groups.values()){
  let direction=directions.size===1?[...directions][0]:0;
  const expected=direction===1?group.directed:group.directed.slice().reverse().map(rev);
  const first=route.indexOf(expected[0]);
  const complete=direction!==0&&!group.closed&&edges.length===expected.length&&first>=0&&expected.every((e,i)=>route[first+i]===e);
  let start=0,end=g.durationMs,refined=false;
  // A pushback touching a recorded corridor is direction-exclusive in both
  // directions; its time window includes the reverse and forward portions.
  // Reverse-only branches outside the recorded route are not inferred.
  const lines=group.directed.map(e=>idx.edges.get(key(...e.split(":")))).filter(Boolean);
  if(g.departure?.reverse?.length&&(!primitives||r==null||primitives.some(s=>s.reverse&&lines.some(([a,b])=>nearEdge(s.points,a,b,r)))))direction=0;
  if(complete&&primitives?.length&&r!=null&&lines.length===group.directed.length){
   const hits=primitives.filter(s=>lines.some(([a,b])=>nearEdge(s.points,a,b,r)));
   if(hits.length){start=Math.max(0,Math.min(...hits.map(s=>s.start)));end=Math.min(g.durationMs,Math.max(...hits.map(s=>s.end)));refined=end>start;}
   if(!refined){start=0;end=g.durationMs;}
  }
  rows.push({id:group.id,direction,edges,start,end,refined});
 }
 byData.set(data,{arrival,rows});return rows;
}
// null means that callers must retain legacy whole-route direction checks.
export function corridorConflicts(g,peer,start){
 if(!peer?.ground||!peer.data)return null;
 const a=corridorWindows(g,peer.data,!!g.stand),b=corridorWindows(peer.ground,peer.data,peer.arrival);
 if(!a||!b)return null;
 const result=new Set();
 for(const x of a)for(const y of b){
  if(x.id!==y.id||x.direction!==0&&x.direction===y.direction)continue;
  if(start+x.start<peer.start+y.end&&start+x.end>peer.start+y.start)for(const edge of x.edges)result.add(edge);
 }
 return [...result];
}
