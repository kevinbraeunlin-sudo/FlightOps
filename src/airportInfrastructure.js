import {repairStandConnections} from "./standConnectionRepairs.js";
import {normalizeGseInfrastructure} from "./gseInfrastructure.js";
// OSM community data for simulation only. Nearby features are not verified airport membership.
export const INFRA_SCHEMA=1;
export const INFRA_ENDPOINTS=Object.freeze(["https://overpass.private.coffee/api/interpreter","https://overpass-api.de/api/interpreter"]);
export const INFRA_TYPES=["runway","taxiway","taxilane","apron","gate","parking_position","terminal","hangar"];
export const INFRA_LABELS={runway:"Runways",taxiway:"Taxiways",taxilane:"Taxilanes",apron:"Aprons",gate:"Gates",parking_position:"Parking stands",terminal:"Terminals",hangar:"Hangars"};
export const MAX_CACHE=12;
export const CACHE_AGE=30*86400000;
export const MAX_RESPONSE=12*1024*1024;
const finitePoint=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
export function queryRadius(a){return a.type==="large_airport"?6000:a.type==="medium_airport"?4000:2000;}
export function infrastructureBounds(a){
 if(!a||!Number.isSafeInteger(a.id)||a.id<=0||!finitePoint({lat:a.lat,lon:a.lng}))throw Error("Invalid airport coordinates");
 const d=queryRadius(a)/110574,south=Math.max(-90,a.lat-d),north=Math.min(90,a.lat+d);
 const extreme=Math.max(Math.abs(south),Math.abs(north)),dl=extreme>=90?180:Math.min(180,queryRadius(a)/(111320*Math.cos(extreme*Math.PI/180)));
 if(dl>=180)return [[south,-180,north,180]];
 const west=a.lng-dl,east=a.lng+dl;
 if(west< -180)return [[south,west+360,north,180],[south,-180,north,east]];
 if(east>180)return [[south,west,north,180],[south,-180,north,east-360]];
 return [[south,west,north,east]];
}
export function infrastructureQuery(a){
 const boxes=infrastructureBounds(a);
 // Exact tag values permit indexed selection rather than scanning regex matches.
 const statements=boxes.flatMap(b=>{const box="("+b.map(n=>n.toFixed(6)).join(",")+")";return INFRA_TYPES.flatMap(k=>["node","way"].map(type=>type+'["aeroway"="'+k+'"]'+box+";"));}).join("");
 return "[out:json][timeout:60][maxsize:67108864];("+statements+");out body geom;";
}
const textTag=s=>typeof s==="string"?s.slice(0,160):"";
export function distanceMeters(a,b){const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLon=(b.lon-a.lon)*r;const h=Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLon/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));}
export function normalizeInfrastructure(raw,a,now){
 infrastructureQuery(a);
 if(!raw||!Array.isArray(raw.elements)||raw.remark)throw Error("Incomplete Overpass response");
 if(raw.elements.length>18000)throw Error("Airport response exceeds local feature limit");
 const seen=new Set(),features=[];let points=0;
 for(const e of raw.elements){
  const kind=e?.tags?.aeroway;if(!INFRA_TYPES.includes(kind)||!["node","way"].includes(e.type)||!Number.isSafeInteger(e.id)||e.id<=0)continue;
  const id=e.type+"/"+e.id;if(seen.has(id))continue;
  const coords=e.type==="node"?[e]:e.geometry;
  if(!Array.isArray(coords)||!coords.length||coords.some(p=>!finitePoint(p)))continue;
  points+=coords.length;if(points>200000)throw Error("Airport response exceeds local geometry limit");
  const geometry=coords.map(p=>({lat:p.lat,lon:p.lon}));
  const nodeIds=e.type==="node"?[e.id]:Array.isArray(e.nodes)&&e.nodes.length===geometry.length&&e.nodes.every(n=>Number.isSafeInteger(n)&&n>0)?e.nodes.slice():[];
  const closed=geometry.length>3&&geometry[0].lat===geometry.at(-1).lat&&geometry[0].lon===geometry.at(-1).lon;
  const area=e.tags.area==="yes"||(["apron","terminal","hangar"].includes(kind)&&closed&&e.tags.area!=="no");
  features.push({id,kind,ref:textTag(e.tags.ref),name:textTag(e.tags.name),surface:textTag(e.tags.surface),area,geometry,nodeIds,oneway:textTag(e.tags.oneway),...(kind==="parking_position"?{maxWingspanM:(()=>{const v=String(e.tags.max_wingspan||"").trim().match(/^(\d+(?:\.\d+)?)\s*(?:m)?$/);return v&&+v[1]>0&&+v[1]<=200?+v[1]:null;})(),remote:e.tags.parking_position==="remote"||e.tags.jet_bridge==="no"}:{})});
  seen.add(id);
 }
 const counts=Object.fromEntries(INFRA_TYPES.map(k=>[k,0]));for(const f of features)counts[f.kind]++;
 const gse=normalizeGseInfrastructure(raw.gseElements);
 return repairStandConnections({...(gse?{gse}:{}),schema:INFRA_SCHEMA,airportId:a.id,lat:a.lat,lng:a.lng,radius:queryRadius(a),coverage:"bbox",fetchedAt:now,osmTimestamp:typeof raw.osm3s?.timestamp_osm_base==="string"?raw.osm3s.timestamp_osm_base:null,features,counts,graph:buildGroundGraph(features)},a.icao||a.ident||a.gps);
}
export function buildGroundGraph(features){
 const nodes={},edges=[],seen=new Set(),neighbors=new Map();
 for(const f of features){
  if(!["runway","taxiway","taxilane"].includes(f.kind)||f.area||f.geometry.length<2||f.nodeIds.length!==f.geometry.length)continue;
  for(let i=1;i<f.nodeIds.length;i++){
   const from=f.nodeIds[i-1],to=f.nodeIds[i];if(from===to)continue;
   const lengthM=distanceMeters(f.geometry[i-1],f.geometry[i]);if(!Number.isFinite(lengthM)||lengthM<=0)continue;
   const key=f.id+":"+i;if(seen.has(key))continue;seen.add(key);
   nodes[from]=f.geometry[i-1];nodes[to]=f.geometry[i];
   edges.push({from,to,lengthM,kind:f.kind,wayId:f.id,ref:f.ref,oneway:f.oneway});
   if(!neighbors.has(from))neighbors.set(from,new Set());if(!neighbors.has(to))neighbors.set(to,new Set());neighbors.get(from).add(to);neighbors.get(to).add(from);
  }
 }
 let components=0;const visited=new Set();for(const id of neighbors.keys()){if(visited.has(id))continue;components++;const stack=[id];visited.add(id);while(stack.length){for(const other of neighbors.get(stack.pop()))if(!visited.has(other)){visited.add(other);stack.push(other);}}}
 const positions=features.filter(f=>f.kind==="gate"||f.kind==="parking_position").map(f=>({featureId:f.id,connectedNodeIds:f.nodeIds.filter(id=>Object.hasOwn(nodes,id))}));
 return {nodes,edges,components,positions};
}
export function cacheMatches(d,a){return !!d&&d.schema===INFRA_SCHEMA&&d.airportId===a.id&&d.lat===a.lat&&d.lng===a.lng&&Number.isFinite(d.fetchedAt)&&Array.isArray(d.features)&&!!d.graph&&!!d.counts;}
export function cacheStatus(d,a,now){return !cacheMatches(d,a)?"missing":now-d.fetchedAt>CACHE_AGE?"stale":"fresh";}
export function evictionKeys(records,keepId,protectedIds=[]){
 const pinned=new Set(protectedIds);
 const unpinned=records.filter(x=>x.airportId!==keepId&&!pinned.has(x.airportId)).sort((a,b)=>b.fetchedAt-a.fetchedAt);
 return unpinned.slice(pinned.has(keepId)?MAX_CACHE:MAX_CACHE-1).map(x=>x.airportId);
}
export function projectedPoint(p,a){const dLon=((p.lon-a.lng+180)%360+360)%360-180;return [dLon*111320*Math.max(.01,Math.cos(a.lat*Math.PI/180)),(a.lat-p.lat)*111320];}

// Display only: fit the principal airport ground layout, not distant objects
// returned by the surrounding OSM query. All features remain available by pan
// and zoom-out; no data or routing geometry is removed.
export function clampGroundMapZoom(z){return Math.max(.125,Math.min(256,z));}
export function airportGroundMapFit(shapes,aspect=1){
 const points=rows=>rows.flatMap(f=>f.pts||[]).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
 function bounds(pts){let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const [x,y] of pts){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}return {x0,x1,y0,y1};}
 const runwayPoints=points(shapes.filter(f=>f.kind==="runway"));
 let core=runwayPoints;
 if(core.length){
  const b=bounds(core),margin=750;
  const nearby=points(shapes.filter(f=>["taxiway","taxilane","apron","gate","parking_position","terminal","hangar"].includes(f.kind))).filter(([x,y])=>x>=b.x0-margin&&x<=b.x1+margin&&y>=b.y0-margin&&y<=b.y1+margin);
  core=[...core,...nearby];
 }else core=points(shapes);
 if(!core.length)core=[[0,0]];
 const {x0,x1,y0,y1}=bounds(core),ratio=Number.isFinite(aspect)&&aspect>0?aspect:1;
 return {x:(x0+x1)/2,y:(y0+y1)/2,size:Math.max(250/Math.min(1,ratio),y1-y0,(x1-x0)/ratio)*1.22};
}
