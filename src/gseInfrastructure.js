// GSE source candidates are separate from aircraft geometry. Bbox membership
// and private access do not establish airside access or approved tug parking.
export const GSE_DATA_VERSION=1;
const finite=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
const idOk=n=>Number.isSafeInteger(n)&&n>0;
const same=(a,b)=>a.lat===b.lat&&a.lon===b.lon;
const tag=(t,k)=>typeof t[k]==="string"?t[k].slice(0,160):"";
const length=(a,b)=>Math.hypot((b.lat-a.lat)*111195,(b.lon-a.lon)*111195*Math.cos((a.lat+b.lat)*Math.PI/360));
export function normalizeGseInfrastructure(raw){
 if(raw==null)return null;
 if(!Array.isArray(raw)||raw.length>18000)throw Error("Invalid GSE candidate data");
 const roads=[],parking=[],seen=new Set(),nodes={},conflicts=new Set();let points=0;
 for(const e of raw){
  const t=e?.tags??{},isRoad=e?.type==="way"&&(t.highway==="service"||t.aeroway==="service_road"),isParking=t.parking==="ground_support_equipment"||t.aeroway==="vehicle_parking";
  if(!idOk(e?.id)||!["way","node"].includes(e?.type)||!isRoad&&!isParking)continue;
  const id=e.type+"/"+e.id;if(seen.has(id))continue;seen.add(id);
  const coords=e.type==="node"?[e]:e.geometry;
  if(!Array.isArray(coords)||!coords.length||coords.some(p=>!finite(p)))continue;
  points+=coords.length;if(points>200000)throw Error("GSE geometry exceeds limit");
  const ids=e.type==="node"?[e.id]:Array.isArray(e.nodes)&&e.nodes.length===coords.length&&e.nodes.every(idOk)?e.nodes.slice():[];
  const geometry=coords.map(p=>({lat:p.lat,lon:p.lon})),meta={id,geometry,nodeIds:ids,name:tag(t,"name"),ref:tag(t,"ref"),airside:tag(t,"airside"),access:tag(t,"access"),motorVehicle:tag(t,"motor_vehicle"),vehicle:tag(t,"vehicle"),oneway:tag(t,"oneway"),sourceTag:isRoad?(t.aeroway==="service_road"?"aeroway=service_road":"highway=service"):(t.aeroway==="vehicle_parking"?"aeroway=vehicle_parking":"parking=ground_support_equipment")};
  if(isParking)parking.push(meta);
  if(!isRoad||isParking||t.area==="yes"||ids.length<2||t.junction==="roundabout"&&!meta.oneway||!["","yes","1","true","no","0","false","-1"].includes(meta.oneway)||[meta.access,meta.vehicle,meta.motorVehicle].includes("no"))continue;
  roads.push(meta);
  ids.forEach((n,i)=>{if(nodes[n]&&!same(nodes[n],geometry[i]))conflicts.add(n);else nodes[n]=geometry[i];});
 }
 const edges=[];
 for(const r of roads)for(let i=1;i<r.nodeIds.length;i++){
  const from=r.nodeIds[i-1],to=r.nodeIds[i],a=nodes[from],b=nodes[to];
  if(from===to||conflicts.has(from)||conflicts.has(to)||Math.abs(a.lon-b.lon)>180)continue;
  const lengthM=length(a,b);if(lengthM<.05||lengthM>10000)continue;
  edges.push({from,to,lengthM,wayId:r.id,oneway:r.oneway});
 }
 for(const n of conflicts)delete nodes[n];
 const connected=new Set(edges.flatMap(e=>[e.from,e.to]));
 return {version:GSE_DATA_VERSION,roads,parking:parking.map(p=>({...p,connectedNodeIds:p.nodeIds.filter((n,i)=>connected.has(n)&&nodes[n]&&same(nodes[n],p.geometry[i]))})),graph:{nodes,edges},reviewRequired:true};
}
export function gseCoverage(data){
 const g=data?.gse;
 if(!g)return {status:"not extracted",roads:0,parking:0,connectedParking:0};
 return {status:g.roads.length?"review required":"no road candidates",roads:g.roads.length,parking:g.parking.length,connectedParking:g.parking.filter(p=>p.connectedNodeIds.length).length};
}
// Directed route restricted to explicitly reviewed source way IDs.
export function reviewedGseRoute(g,{fromNodeId,toNodeId,approvedWayIds}={}){
 if(g?.version!==GSE_DATA_VERSION||!idOk(fromNodeId)||!idOk(toNodeId)||fromNodeId===toNodeId||!Array.isArray(approvedWayIds)||!approvedWayIds.length||!g.graph.nodes[fromNodeId]||!g.graph.nodes[toNodeId])return null;
 const approved=new Set(approvedWayIds),known=new Set(g.roads.map(r=>r.id));
 if([...approved].some(id=>!known.has(id)))return null;
 const adj=new Map(),add=(from,to,e)=>{if(!adj.has(from))adj.set(from,[]);adj.get(from).push({to,e});};
 for(const e of g.graph.edges){if(!approved.has(e.wayId))continue;if(e.oneway!=="-1")add(e.from,e.to,e);if(!["yes","1","true"].includes(e.oneway))add(e.to,e.from,e);}
 const best=new Map([[fromNodeId,0]]),prev=new Map(),open=new Set([fromNodeId]);let visited=0,found=false;
 while(open.size&&visited++<18000){
  let n=null;for(const x of open)if(n===null||best.get(x)<best.get(n)||best.get(x)===best.get(n)&&x<n)n=x;
  open.delete(n);if(n===toNodeId){found=true;break;}
  for(const {to,e} of adj.get(n)??[]){const d=best.get(n)+e.lengthM;if(d<(best.get(to)??Infinity)){best.set(to,d);prev.set(to,{from:n,wayId:e.wayId});open.add(to);}}
 }
 if(!found)return null;
 const nodes=[toNodeId],wayIds=[];while(nodes[0]!==fromNodeId){const p=prev.get(nodes[0]);if(!p||nodes.length>2001)return null;nodes.unshift(p.from);wayIds.unshift(p.wayId);}
 return {nodes,wayIds,distanceM:best.get(toNodeId),points:nodes.map(n=>({lat:g.graph.nodes[n].lat,lng:g.graph.nodes[n].lon}))};
}
