import {expandUndirectedEdges} from "./standConnectionRepairs.js";
// Read-only, simulation-only observation at one authoritative simulation time.
 // Never infer new taxi links, modify trajectories or issue clearances.
const R=6371000,rad=Math.PI/180;
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
const xy=(p,origin)=>[((p.lng-origin.lng+540)%360-180)*rad*R*Math.cos(origin.lat*rad),(p.lat-origin.lat)*rad*R];
const metres=(a,b)=>Math.hypot(...xy(a,b));
const edgeKey=(a,b)=>a<b?a+":"+b:b+":"+a;
const graphCache=new WeakMap();
function mappedEdges(data){
 const graph=data?.graph;if(!graph?.edges||!graph.nodes)return null;
 let byNodes=graphCache.get(graph.edges);if(!byNodes){byNodes=new WeakMap();graphCache.set(graph.edges,byNodes);}
 if(byNodes.has(graph.nodes))return byNodes.get(graph.nodes);
 const edges=new Map();
 for(const e of graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind))continue;
  const a=graph.nodes[e.from],b=graph.nodes[e.to];if(!a||!b)continue;
  const from={lat:a.lat,lng:a.lon},to={lat:b.lat,lng:b.lon};
  if(valid(from)&&valid(to))edges.set(edgeKey(e.from,e.to),{from,to,fromId:e.from,toId:e.to});
 }
 byNodes.set(graph.nodes,edges);return edges;
}
function segmentDistance(p,e){
 const [x,y]=xy(e.from,p),[u,v]=xy(e.to,p),dx=u-x,dy=v-y,l=dx*dx+dy*dy;
 const t=l?Math.max(0,Math.min(1,-(x*dx+y*dy)/l)):0;
 return Math.hypot(x+t*dx,y+t*dy);
}
const PHASES=new Set(["Pushback","Taxi-out","Line-up","Taxi-in","Hold short"]);
export function groundOccupancy(markers,ground,at){
 const aircraft=[],byAirport=new Map(),edges=new Map();
 for(const m of markers||[]){
  if(m.parked||m.airborne!==false||!PHASES.has(m.phase)||!valid(m))continue;
  const f=m.motionFlight,arrival=m.phase==="Taxi-in",airport=arrival?f?.destination:f?.origin,g=arrival?f?.groundArrival:f?.groundDeparture;
  if(!airport||!g||g.blocked)continue;
  const index=mappedEdges(ground?.[airport.id]),nearNodes=new Set();let edge=null,best=18;
  for(const id of expandUndirectedEdges(g.taxiRoute?.edges,ground?.[airport.id])){
   const e=index?.get(id);if(!e)continue;
   if(metres(m,e.from)<=40)nearNodes.add(e.fromId);if(metres(m,e.to)<=40)nearNodes.add(e.toId);
   const d=segmentDistance(m,e);if(d<best||d===best&&(edge===null||id<edge)){best=d;edge=id;}
  }
  const heading=Number.isFinite(m.heading)?(m.heading+(m.phase==="Pushback"?180:0))%360:null;
  const a={id:m.id,number:m.number||m.registration||String(m.id),airportId:airport.id,airport:airport.iata||airport.icao||airport.ident,lat:m.lat,lng:m.lng,heading,phase:m.phase,edge,nodes:[...nearNodes]};
  aircraft.push(a);if(!byAirport.has(a.airportId))byAirport.set(a.airportId,[]);byAirport.get(a.airportId).push(a);
  if(edge){const k=a.airportId+":"+edge;if(!edges.has(k))edges.set(k,{airportId:a.airportId,edge,aircraftIds:[]});edges.get(k).aircraftIds.push(a.id);}
 }
 const conflicts=[];let candidatePairs=0,totalPairs=0;
 for(const list of byAirport.values()){
  totalPairs+=list.length*(list.length-1)/2;
  const order=list.map((a,i)=>({i,lat:a.lat})).sort((a,b)=>a.lat-b.lat||a.i-b.i),near=Array.from({length:list.length},()=>[]);
  // Latitude difference alone is a lower bound of the existing distance.
  // Never discard a possible pair within the largest diagnostic radius.
  const latitudeLimit=150/(R*rad)+1e-10;
  for(let i=0;i<order.length;i++)for(let j=i+1;j<order.length&&order[j].lat-order[i].lat<=latitudeLimit;j++){
   const a=order[i].i,b=order[j].i;near[Math.min(a,b)].push(Math.max(a,b));
  }
  for(let i=0;i<list.length;i++)for(const j of near[i].sort((a,b)=>a-b)){
  const a=list[i],b=list[j];candidatePairs++;
  const distanceM=metres(a,b);if(distanceM>150)continue;
  const sameEdge=a.edge!==null&&a.edge===b.edge,sharedNode=a.nodes.some(n=>b.nodes.includes(n));
  if(!(sameEdge&&distanceM<=150||sharedNode&&distanceM<=80||distanceM<=60))continue;
  const delta=a.heading===null||b.heading===null?null:Math.abs((b.heading-a.heading+540)%360-180);
  const kind=sameEdge?(delta===null?"shared segment":delta>135?"opposing":delta<45?"following":"shared segment"):sharedNode?"junction":"proximity";
  conflicts.push({airportId:a.airportId,airport:a.airport,aircraftIds:[a.id,b.id],numbers:[a.number,b.number],kind,distanceM:Math.round(distanceM)});
 }
 }
 return {at,aircraft,occupied:[...edges.values()],unlocated:aircraft.filter(a=>a.edge===null).length,conflicts,candidatePairs,totalPairs};
}
