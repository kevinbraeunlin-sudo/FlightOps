// POE-04 first outbound slice. Deterministic 1s game simulation, no real ATC.
// Local metre envelopes retain the accepted 5m/side aircraft dimensions.
// No future taxiway time reservation. A short physical stopping horizon is
// protected at each simultaneous step; aircraft can follow as space opens.
import {aircraftFootprint,projectAirportMetres as project,footprintRadius as radius,protectedFootprintsOverlap as intersects,protectedFootprintSetsOverlap as hit} from "./aircraftFootprints.js";
import {getAircraft} from "./aircraft.js";
import {getGroundVehicle,gameTugForAircraft} from "./groundVehicles.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {buildSmoothGroundPlan,groundPrimitivePosition,joinGroundPrimitives} from "./smoothGroundMotion.js";
import {physicalRunway} from "./runwayIdentity.js";
import {stoppedWaitCycles} from "./groundDeadlock.js";
export const LIVE_STEP_MS=1000;
const KT=.514444,EPS=1e-6,angle=(a,b)=>Math.abs((a-b+540)%360-180);
export function liveGroundPath(points,modelId,speedKt,reverse=false,towGeometry=false,maxTaxiSpeedKt=null){
 const plan=buildSmoothGroundPlan(points,speedKt,modelId,false,reverse?"reverse":"forward",1,1,null,towGeometry);
 let length=0;
 const parts=(towGeometry?plan.parts:[...new Set(plan.segments.map(s=>s.p))]).map(p=>{const row={p,start:length,end:length+p.length};length=row.end;return row;});
 const kin=taxiDynamics(modelId,reverse?0:1);
 if(!reverse&&Number.isInteger(maxTaxiSpeedKt)&&maxTaxiSpeedKt>=10&&maxTaxiSpeedKt<=35){
  const max=maxTaxiSpeedKt*KT;
  for(let i=0;i<parts.length;i++){
   const row=parts[i],primitive=row.p,straight=!primitive.control&&i<parts.length-1&&primitive.phase==="Taxi-out"&&primitive.cap>=Math.min(speedKt,kin.straightKt)*KT-1e-6;
   row.p={...primitive,cap:straight?max:Math.min(max,primitive.cap)};
  }
  return {parts,length,reverse,modelId,kin:{...kin,straightKt:maxTaxiSpeedKt}};
 }
 return {parts,length,reverse,modelId,kin};
}
// Append a verified taxi continuation without a synthetic stop at the
// runway-exit endpoint. Only the junction is rounded; the prior path is
// unchanged, and ordinary taxi primitives keep their own lower caps.
export function joinLiveGroundPaths(prefix,suffix){
 if(!prefix?.parts?.length||!suffix?.parts?.length||prefix.reverse||suffix.reverse||prefix.modelId!==suffix.modelId)return null;
 const last=prefix.parts.at(-1),first=suffix.parts[0],seam=joinGroundPrimitives(last.p,first.p,prefix.modelId);
 if(!seam)return null;
 let length=0;
 const parts=[...prefix.parts.slice(0,-1).map(r=>r.p),...seam.parts,...suffix.parts.slice(1).map(r=>r.p)].map(p=>{const row={p,start:length,end:length+p.length};length=row.end;return row;});
 return {parts,length,reverse:false,modelId:prefix.modelId,kin:{...suffix.kin,straightKt:Math.max(prefix.kin.straightKt,suffix.kin.straightKt)},unchangedUntilM:last.start+seam.prefixKeep};
}
// Uncoupled GSE path: same swept-box controller, distinct model namespace and provisional kinetics.
export function liveGsePath(points,vehicleId){
 if(!getGroundVehicle(vehicleId))throw Error("Unknown ground vehicle");
 const plan=buildSmoothGroundPlan(points,22.5,null,false,"forward",1,0);let length=0;
 const parts=[...new Set(plan.segments.map(s=>s.p))].map(p=>{const row={p:{...p,cap:Math.min(p.cap,(p.control?6:12)*KT)},start:length,end:length+p.length};length=row.end;return row;});
 return {parts,length,reverse:false,modelId:"gse:"+vehicleId,kin:{acceleration:.7,deceleration:1,straightKt:12}};
}
function firstPart(path,s,epsilon=0){
 let lo=0,hi=path.parts.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(path.parts[mid].end<=s+epsilon)lo=mid+1;else hi=mid;}
 return lo;
}
function rowAt(path,s){return path.parts[Math.min(path.parts.length-1,firstPart(path,s,EPS))];}
export function livePose(path,s,speed=0){
 const row=rowAt(path,s),p=groundPrimitivePosition(row.p,Math.max(0,Math.min(row.p.length,s-row.start)));
 return {...p,heading:(p.heading+(path.reverse?180:0))%360,groundSpeedKt:speed/KT};
}
export function liveShape(p,modelId,origin,towAttached=false){
 const g=typeof modelId==="string"&&modelId.startsWith("gse:")?getGroundVehicle(modelId.slice(4)):null;
 const m=g?{lengthM:g.lengthM,wingspanM:g.widthM}:getAircraft(modelId),r=aircraftFootprint({...project(p,origin),heading:p.heading,lengthM:m?.lengthM,wingspanM:m?.wingspanM});
 // Only a stand-transfer job explicitly opts into the forward extension.
 // The original rear and lateral limits stay fixed. Include the schematic
 // docking/withdrawal range, rather than only the nominal attached pose.
 const tug=towAttached&&!g?gameTugForAircraft(m):null;
 if(tug){const shift=(4+tug.lengthM)/2;r.x+=r.u.x*shift;r.y+=r.u.y*shift;r.halfLength+=shift;}
 return r;
}
// Cover a complete path interval. On a straight piece an oriented swept
// rectangle is exact up to projection allowance. On rounded quadratic turns
// use the midpoint box expanded by maximum centre travel and rotational
// displacement (monotone tangent rotation). 2m projection/arc error allowance.
export function liveSweep(path,from,to,origin,stable=false,towAttached=false){
 return sweep(path,from,to,origin,stable,towAttached,null);
}
// A synchronous read-only scan of ONE immutable path and airport origin.
// Reuse only the existing exact fixed curve bins. Endpoints, partial
// straight sweeps and every intersection test remain fresh. No state,
// cross-checkpoint cache, traffic snapshot or saved movement is retained.
export function createStableSweepScan(path,origin,towAttached=false){
 const cache=new WeakMap();
 return (from,to)=>sweep(path,from,to,origin,true,towAttached,cache);
}
// Private one-tick cache: only fixed, whole-primitive curve bins have
// invariant geometry across candidate braking distances. All partial
// straight sweeps, endpoints and collision tests are freshly evaluated.
// Path/row identities and tow configuration are separate; the cache never
// survives a tick or leaves the controller, and its boxes are read-only.
function fixedCurveBin(cache,path,row,i,towAttached,build){
 let rows=cache.get(path);if(!rows)cache.set(path,rows=new WeakMap());
 let bins=rows.get(row);if(!bins)rows.set(row,bins=[new Map(),new Map()]);
 const values=bins[towAttached?1:0];
 if(!values.has(i))values.set(i,build());
 return values.get(i);
}
function sweep(path,from,to,origin,stable=false,towAttached=false,cache=null){
 const result=[],lo=Math.max(0,from),hi=Math.min(path.length,Math.max(lo,to));
 if(hi-lo<EPS)return [liveShape(livePose(path,lo),path.modelId,origin,towAttached)];
 for(let k=firstPart(path,lo);k<path.parts.length;k++){
  const row=path.parts[k];if(row.start>=hi)break;
  const a=Math.max(lo,row.start),b=Math.min(hi,row.end);if(b<=a)continue;
  // Braking envelopes use fixed curve bins. A shorter braking interval
  // must not introduce a larger differently oriented mid-curve rectangle.
  const fixed=stable&&!!row.p.control,binLo=fixed?row.start:a,binHi=fixed?row.end:b;
  const n=row.p.control?Math.max(1,Math.ceil((binHi-binLo)/4)):1;
  const first=fixed?Math.max(0,Math.floor((a-binLo)/(binHi-binLo)*n)):0,last=fixed?Math.min(n,Math.ceil((b-binLo)/(binHi-binLo)*n)):n;
  for(let i=first;i<last;i++){
   const build=()=>{
    const x=binLo+(binHi-binLo)*i/n,y=binLo+(binHi-binLo)*(i+1)/n,m=(x+y)/2;
    const at=d=>{const q=groundPrimitivePosition(row.p,d-row.start);return {...q,heading:(q.heading+(path.reverse?180:0))%360};};
    const mid=at(m),r=liveShape(mid,path.modelId,origin,towAttached),half=(y-x)/2;
    if(row.p.control){
     const turn=Math.max(angle(mid.heading,at(x).heading),angle(mid.heading,at(y).heading))*Math.PI/180;
     // The shifted centre also rotates about the aircraft centre on a turn.
     // Avoid the extra projection entirely for ordinary non-tow traffic.
     const centreShift=towAttached?Math.hypot(r.x-project(mid,origin).x,r.y-project(mid,origin).y):0;
     const pad=half+2*(Math.hypot(r.halfLength,r.halfWidth)+centreShift)*Math.sin(turn/2)+2;r.halfLength+=pad;r.halfWidth+=pad;
    }else{r.halfLength+=half+.2;r.halfWidth+=.2;}
    return r;
   };
   result.push(fixed&&cache?fixedCurveBin(cache,path,row,i,towAttached,build):build());
  }
 }
 result.push(liveShape(livePose(path,lo),path.modelId,origin,towAttached),liveShape(livePose(path,hi),path.modelId,origin,towAttached));
 return result;
}
// Game-only apron towing clearance: 5m combined between rectangular
// envelopes of the tow and a verified stationary parked aircraft.
// All moving traffic, runway protection and unclassified obstacles retain
// their original 5m per side. Swept travel/rotation pads remain intact.
export const TOW_PARKED_CLEARANCE_M=5;
const towParkedShape=r=>({...r,halfLength:r.halfLength-(5-TOW_PARKED_CLEARANCE_M/2),halfWidth:r.halfWidth-(5-TOW_PARKED_CLEARANCE_M/2)});
const towParkedIntersects=(a,b)=>intersects(towParkedShape(a),towParkedShape(b));
export function liveRunwayIntrusion(pose,modelId,origin,barriers,towAttached=false){if(!barriers.length)return [];const shape=liveShape(pose,modelId,origin,towAttached);return barriers.filter(r=>intersects(shape,r.shape)).map(r=>r.key??"unidentified");}
// The apt.dat routing chain often starts at the first taxiway junction,
// not the physical runway end. Protect the actual source runway independently
// of the graph; never add a taxi node, edge, or takeoff/landing clearance.
function xpPhysicalRunwayBarriers(data,origin){
 if(data.source!=="x-plane-apt.dat"||data.eligibleForProduction!==false||data.airportId!==origin.id||data.code!==(origin.icao||origin.ident))return [];
 const result=[];
 for(const raw of data.xpRunways??[]){
  const ends=raw.ends;
  if(ends?.length!==2)continue;
  const key=physicalRunway(ends[0].ident);
  if(!key||physicalRunway(ends[1].ident)!==key||ends[0].ident===ends[1].ident)continue;
  const group=(data.features??[]).find(f=>f.id?.startsWith("xp-runway/")&&f.kind==="runway"&&f.ref.split("/").sort().join("/")===key);
  if(!group||group.geometry?.length<2||ends.some(e=>!Number.isFinite(e.position?.lat)||!Number.isFinite(e.position?.lon)))continue;
  const a=project({lat:ends[0].position.lat,lng:ends[0].position.lon},origin),b=project({lat:ends[1].position.lat,lng:ends[1].position.lon},origin);
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(!Number.isFinite(len)||len<100||!Number.isFinite(raw.widthM)||raw.widthM<=0)continue;
  const u={x:dx/len,y:dy/len},v={x:dy/len,y:-dx/len};
  // Verify the exact named graph is on this physical axis. Inconsistent
  // source geometry stays blocked rather than snapping it onto a runway.
  if(!group.geometry.every(q=>{const p=project({lat:q.lat,lng:q.lon},origin),x=p.x-a.x,y=p.y-a.y,along=x*u.x+y*u.y,cross=x*v.x+y*v.y;return Math.abs(cross)<=5&&along>=-15&&along<=len+15;}))continue;
  result.push({key,shape:{x:(a.x+b.x)/2,y:(a.y+b.y)/2,u,v,halfLength:len/2+10,halfWidth:Math.max(40,raw.widthM/2+10)}});
 }
 return result;
}
export function runwayBarriers(data,origin){
 return [...xpPhysicalRunwayBarriers(data,origin),...(data.features||[]).filter(f=>f.kind==="runway"&&!f.area&&f.geometry?.length>=2).flatMap(f=>{
  const keys=[...new Set(String(f.ref||"").split(/[\s/;,]+/).map(physicalRunway).filter(Boolean))];
  return f.geometry.slice(1).flatMap((b,i)=>{
   const a=f.geometry[i],x=project({lat:a.lat,lng:a.lon},origin),y=project({lat:b.lat,lng:b.lon},origin),dx=y.x-x.x,dy=y.y-x.y,len=Math.hypot(dx,dy);if(len<.1)return [];
   // Conservative 60m assumed pavement + 10m game margin, not surveyed width.
   // Reviewed MMMX 05L threshold: the bundled catalogue is 10.7m from
   // the mapped endpoint of this exact way. Expand protection by 2m here
   // only, without shifting the runway or accepting an unprotected point.
   const mexico05L=String(data.icao||origin.icao||origin.ident||"").toUpperCase()==="MMMX"&&f.id==="way/515699222"&&keys.length===1&&keys[0]==="05L/23R"&&[a,b].some(q=>Math.abs(q.lat-19.4276253)<.000005&&Math.abs(q.lon+99.0904019)<.000005);
   return [{key:keys.length===1?keys[0]:null,shape:{x:(x.x+y.x)/2,y:(x.y+y.y)/2,u:{x:dx/len,y:dy/len},v:{x:dy/len,y:-dx/len},halfLength:len/2+(mexico05L?12:10),halfWidth:40}}];
  });
 })];
}
export function liveRunwayLimit(path,barriers,origin,selected,from=0,towAttached=false){
 const own=physicalRunway(selected);
 if(!barriers.length)return {distance:0,kind:"unknown runway geometry"};
 if(!Number.isFinite(from)||from<0||from>path.length)return {distance:0,kind:"unknown runway geometry"};
 // All barrier shapes are constant for this synchronous geometry scan. Reuse
 // their exact broad-phase radii, and compute each newly swept box radius once.
 // The same protectedFootprintsOverlap test and 2m intervals are retained;
 // no clearance, cached movement, or approximated barrier is introduced.
 const protectedBarriers=barriers.map(b=>({key:b.key,shape:b.shape,radius:radius(b.shape)}));
 const initial=liveShape(livePose(path,from),path.modelId,origin,towAttached),initialRadius=radius(initial);
 if(protectedBarriers.some(b=>intersects(initial,b.shape,initialRadius,b.radius)))return {distance:from,kind:"already inside runway protection"};
 // Inspect successive swept portions. Never cross any runway without Tower.
 // 2m resolution, stop at last fully clear interval boundary.
 for(let a=from;a<path.length-EPS;a+=2){
  const b=Math.min(path.length,a+2),s=liveSweep(path,a,b,origin,false,towAttached);
  let touchingOwn=false;
  for(const shape of s){
   const sweptRadius=radius(shape);
   for(const barrier of protectedBarriers)if(intersects(shape,barrier.shape,sweptRadius,barrier.radius)){
    if(path.reverse||!own||barrier.key!==own)return {distance:a,kind:"runway crossing required"};
    touchingOwn=true;
   }
  }
  if(touchingOwn)return {distance:a,kind:"holding point"};
 }
 return {distance:path.length,kind:path.reverse?"pushback complete":"runway entry not verified"};
}
const stopping=(v,brake)=>v*v/(2*brake);
function speedLimit(path,s,end){
 let limit=Math.sqrt(Math.max(0,2*path.kin.deceleration*(end-s)));
 for(let i=firstPart(path,s,EPS);i<path.parts.length;i++){const r=path.parts[i];if(r.start>end)break;
  const d=Math.max(0,r.start-s),energy=2*path.kin.deceleration*d;
  // Farther primitives cannot lower the current braking bound even at zero cap.
  if(energy>limit*limit+1e-7)break;
  limit=Math.min(limit,Math.sqrt(r.p.cap*r.p.cap+energy));
 }
 return limit;
}
export function liveGroundCanContinue(path,s,v,end){
 if(![s,v,end].every(Number.isFinite)||s<0||v<0||end<=s||end>path.length+EPS||v>path.kin.straightKt*KT+EPS)return false;
 const cap=speedLimit(path,s,end);return v*v<=cap*cap+1e-7;
}
function travel(v,w,brake){return w===0&&v<brake?v*v/(2*brake):(v+w)/2;}
function stoppingSweep(v,origin,cache=null){
 if(!v.path)return [liveShape(v.pose,v.modelId,origin,v.towAttached===true)];
 return sweep(v.path,v.s,Math.min(v.end,v.s+stopping(v.v,v.path.kin.deceleration)),origin,true,v.towAttached===true,cache);
}
// Broad phase indexes all current braking envelopes in 100m cells.
function spatialIndex(){
 const cells=new Map(),cell=100;
 const keys=r=>{const d=radius(r),out=[];for(let x=Math.floor((r.x-d)/cell);x<=Math.floor((r.x+d)/cell);x++)for(let y=Math.floor((r.y-d)/cell);y<=Math.floor((r.y+d)/cell);y++)out.push(x+":"+y);return out;};
 return {add(id,shapes,admittedIds=[],parked=false,reserveExemptIds=[]){for(const r of shapes)for(const k of keys(r)){if(!cells.has(k))cells.set(k,[]);cells.get(k).push({id,r,admittedIds,parked,reserveExemptIds});}},
  blocker(id,shapes,ignore=null,towParked=false,optionalReserve=false){for(const r of shapes){const seen=new Set();for(const k of keys(r))for(const x of cells.get(k)||[]){if(x.id===id||x.admittedIds.includes(id)||optionalReserve&&x.reserveExemptIds.includes(id)||ignore?.(x.id)||seen.has(x.r))continue;seen.add(x.r);if(towParked&&x.parked?towParkedIntersects(r,x.r):intersects(r,x.r))return x.id;}}return null;}};
}
// Predictive coordination for verified straight crossing corridors.
// Existing swept-envelope checks remain the final physical authority.
const CROSSING_MARGIN_M = 2;
const cross = (a,b) => a.x*b.y-a.y*b.x;
const dot2 = (a,b) => a.x*b.x+a.y*b.y;
const delta2 = (a,b) => ({x:a.x-b.x,y:a.y-b.y});
const pairId = (a,b) => [a,b].sort((x,y)=>x-y).join(":");
const crossingRunCache = new WeakMap();

// Simulated, not surveyed, taxiway holding lines. One fixed line per
// eligible directed junction approach; the aircraft nose is the reference.
// 55 m is a provisional airport-independent straight-approach setback,
// not a statement about actual markings or declared taxiway widths.
export const JUNCTION_HOLD_SETBACK_M=55,JUNCTION_NOSE_GAP_M=1;
const junctionLineCache=new WeakMap();
function junctionHoldIndex(data,origin){
 if(!data||data.source!=="x-plane-apt.dat"||data.airportId!==origin.id)return null;
 const old=junctionLineCache.get(data);
 if(old?.lat===origin.lat&&old.lng===origin.lng)return old;
 const incoming=new Map(),neighbours=new Map(),runwayNodes=new Set(),positions=new Map(),rows=[];
 const add=(map,id,value)=>{if(!map.has(id))map.set(id,[]);map.get(id).push(value);};
 for(const f of data.features??[]){
  if(f.kind==="runway"){for(const n of f.nodeIds??[])runwayNodes.add(n);continue;}
  if(f.kind!=="taxiway"||f.area||!Array.isArray(f.nodeIds)||!Array.isArray(f.geometry)||f.nodeIds.length!==f.geometry.length)continue;
  const dir=String(f.oneway??"").toLowerCase();
  for(let i=1;i<f.nodeIds.length;i++){
   const a=f.nodeIds[i-1],b=f.nodeIds[i],p=f.geometry[i-1],q=f.geometry[i];
   if(a===b||![p?.lat,p?.lon,q?.lat,q?.lon].every(Number.isFinite))continue;
   const x=project({lat:p.lat,lng:p.lon},origin),y=project({lat:q.lat,lng:q.lon},origin);
   if(Math.hypot(y.x-x.x,y.y-x.y)<.05)continue;
   positions.set(a,x);positions.set(b,y);
   const name=String(f.ref||f.name||"").trim();
   const edge={from:a,to:b,wayId:f.id,name};
   add(neighbours,a,{node:b,name});add(neighbours,b,{node:a,name});
   if(dir!=="-1")add(incoming,b,edge);
   if(!["yes","1","true"].includes(dir))add(incoming,a,{...edge,from:b,to:a});
  }
 }
 const degree=id=>new Set((neighbours.get(id)??[]).map(e=>e.node)).size;
 const junction=id=>degree(id)>=3&&!runwayNodes.has(id);
 for(const [id,p] of positions){
  if(!junction(id))continue;
  for(const approach of incoming.get(id)??[]){
   const q=positions.get(approach.from),d=delta2(p,q),len=Math.hypot(d.x,d.y),u={x:d.x/len,y:d.y/len};
   // Follow only unambiguous collinear inbound taxiway links. Do not
   // extend the line across a previous junction, runway or missing edge.
   let from=approach.from,to=id,covered=len;
   const seen=new Set([id,from]);
   while(covered<180){
    if(degree(from)!==2||runwayNodes.has(from))break;
    const preceding=(incoming.get(from)??[]).filter(e=>e.from!==to);
    const unique=[...new Map(preceding.map(e=>[e.from,e])).values()];
    if(unique.length!==1||seen.has(unique[0].from))break;
    const prev=unique[0].from,r=positions.get(prev),v=delta2(qFor(from),r),m=Math.hypot(v.x,v.y);
    if(m<.05||dot2(v,u)/m<.9999||Math.abs(cross(u,delta2(p,r)))>.5)break;
    covered+=m;seen.add(prev);to=from;from=prev;
   }
   function qFor(n){return positions.get(n);}
   if(covered<JUNCTION_HOLD_SETBACK_M)continue;
   const refs=[...new Set((neighbours.get(id)??[]).filter(e=>e.node!==approach.from&&e.name&&e.name!==approach.name).map(e=>e.name))].sort();
   rows.push({id:String(data.airportId)+":"+String(data.fetchedAt??"")+":"+id+":"+approach.from+":"+approach.wayId,nodeId:id,approachWayId:approach.wayId,approachRef:approach.name,crossingRefs:refs,approachClearM:covered,junction:p,line:{x:p.x-u.x*JUNCTION_HOLD_SETBACK_M,y:p.y-u.y*JUNCTION_HOLD_SETBACK_M},u});
  }
 }
 rows.sort((a,b)=>a.id.localeCompare(b.id));
 const cells=new Map(),cell=100,key=(x,y)=>Math.floor(x/cell)+":"+Math.floor(y/cell);
 for(const h of rows)add(cells,key(h.junction.x,h.junction.y),h);
 const value={lat:origin.lat,lng:origin.lng,rows,near:p=>{
  const out=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)out.push(...(cells.get(key(p.x+x*cell,p.y+y*cell))??[]));return out;
 }};
 junctionLineCache.set(data,value);return value;
}
export function taxiJunctionHoldLines(data,origin){return junctionHoldIndex(data,origin)?.rows??[];}
function mappedNoseHold(index,vehicle,run,along,zone,passing,passingZone,origin){
 if(!index||vehicle.junctionHoldEligible===false||vehicle.path.reverse||vehicle.towAttached||String(vehicle.modelId).startsWith("gse:"))return null;
 const length=getAircraft(vehicle.modelId)?.lengthM;
 if(!Number.isFinite(length)||length<=0)return null;
 const point={x:run.a.x+run.u.x*along,y:run.a.y+run.u.y*along},scale=(run.end-run.start)/run.length;
 for(const h of index.near(point)){
  if(Math.hypot(h.junction.x-point.x,h.junction.y-point.y)>.75||dot2(h.u,run.u)<.9999||h.approachClearM<JUNCTION_HOLD_SETBACK_M+length+JUNCTION_NOSE_GAP_M+5)continue;
  const delta=delta2(h.line,run.a),lineAlong=dot2(delta,run.u);
  if(Math.abs(cross(delta,run.u))>.5)continue;
  const lineAt=run.start+lineAlong*scale,holdAt=lineAt-(length/2+JUNCTION_NOSE_GAP_M)*scale;
  // Never weaken the existing dynamic protected crossing interval.
  // Require the entire aircraft to fit on this straight approach and
  // enough actual stopping distance to obey the newly assigned line.
  if(holdAt<run.start+(length/2+5)*scale||lineAt>run.end+EPS||holdAt>zone.enter+EPS||holdAt>vehicle.end||vehicle.s+stopping(vehicle.v,vehicle.path.kin.deceleration)>holdAt+EPS)continue;
  const waiting=liveShape(livePose(vehicle.path,holdAt),vehicle.modelId,origin),other=liveShape(livePose(passing.path,Math.min(passing.path.length,passingZone.exit)),passing.modelId,origin,passing.towAttached===true);
  const extra=2*(radius(waiting)+radius(other));
  if(hit([waiting],paddedSweep(passing.path,Math.max(0,passingZone.enter),Math.min(passing.path.length,passingZone.exit+extra),origin,passing.towAttached===true)))continue;
  return {holdAt,holdLine:{id:h.id,nodeId:h.nodeId,lineAt,approachRef:h.approachRef,crossingRefs:h.crossingRefs,noseGapM:JUNCTION_NOSE_GAP_M}};
 }
 return null;
}


function straightRuns(path, origin) {
  const cached = crossingRunCache.get(path);
  if (cached?.lat===origin.lat && cached.lng===origin.lng) return cached.runs;
  const runs=[];
  for (const row of path.parts) {
    if (row.p.control) continue;
    const a=project(row.p.a,origin), b=project(row.p.b,origin), d=delta2(b,a);
    const length=Math.hypot(d.x,d.y);
    if (length<.01) continue;
    const u={x:d.x/length,y:d.y/length}, previous=runs.at(-1);
    // Join adjacent collinear graph segments for prediction only.
    if (previous && Math.abs(previous.end-row.start)<EPS &&
        Math.abs(cross(previous.u,u))<.001 && dot2(previous.u,u)>0 &&
        Math.hypot(previous.b.x-a.x,previous.b.y-a.y)<.05 &&
        Math.abs(cross(previous.u,delta2(b,previous.a)))<.10) {
      previous.end=row.end; previous.b=b;
      const span=delta2(b,previous.a);
      previous.length=Math.hypot(span.x,span.y);
      previous.u={x:span.x/previous.length,y:span.y/previous.length};
    } else {
      runs.push({a,b,u,length,start:row.start,end:row.end});
    }
  }
  crossingRunCache.set(path,{lat:origin.lat,lng:origin.lng,runs});
  return runs;
}

// Crossing intervals are measured along the aircraft centre path. Use a
// symmetric bound on the nose-extended tow box for both travel directions;
// the narrower asymmetric box remains the final physical authority.
function crossingShape(p,modelId,origin,towAttached=false){
 const r=liveShape(p,modelId,origin);
 if(towAttached){const tug=gameTugForAircraft(getAircraft(modelId));if(tug)r.halfLength+=4+tug.lengthM;}
 return r;
}
function corridorInterval(own, other, along, footprint, otherFootprint) {
  const sin=Math.abs(cross(own.u,other.u)), cos=Math.abs(dot2(own.u,other.u));
  const radius=(footprint.halfLength*sin+footprint.halfWidth*cos+
    otherFootprint.halfWidth+CROSSING_MARGIN_M)/sin;
  const scale=(own.end-own.start)/own.length;
  return {enter:own.start+(along-radius)*scale,exit:own.start+(along+radius)*scale};
}

// Curve conflicts reuse the same conservative swept boxes as the braking
// controller. Fixed path-relative intervals, not a moving lookahead boundary.
// Subdivide only intersecting intervals; adjacent bins form one local zone.
const CURVE_BIN_M=8,curveConflictCache=new WeakMap();
function intervalsAgainst(path,shapes,origin,towAttached=false){
 const intervals=[];
 const visit=(lo,hi)=>{
  if(!hit(liveSweep(path,lo,hi,origin,false,towAttached),shapes))return;
  if(hi-lo>CURVE_BIN_M){const mid=(lo+hi)/2;visit(lo,mid);visit(mid,hi);return;}
  const prev=intervals.at(-1);
  if(prev&&lo<=prev.exit+EPS)prev.exit=hi;else intervals.push({enter:lo,exit:hi});
 };
 for(const row of path.parts)visit(row.start,row.end);
 return intervals;
}
function sameTurn(a,b,origin){
 if(!b.control)return false;
 return ["a","control","b"].every(k=>{
  const d=delta2(project(a[k],origin),project(b[k],origin));
  return Math.hypot(d.x,d.y)<.2;
 });
}
function paddedSweep(path,lo,hi,origin,towAttached=false){
 return liveSweep(path,lo,hi,origin,false,towAttached).map(r=>({...r,halfLength:r.halfLength+CROSSING_MARGIN_M,halfWidth:r.halfWidth+CROSSING_MARGIN_M}));
}
function turnZones(path,row,other,origin,attached=false,otherAttached=false){
 let others=curveConflictCache.get(path);
 if(!others)curveConflictCache.set(path,others=new WeakMap());
 let entries=others.get(other);
 if(!entries)others.set(other,entries=new Map());
 const key=origin.lat+":"+origin.lng+":"+row.start+":"+Number(attached)+":"+Number(otherAttached);
 if(entries.has(key))return entries.get(key);
 const zones=[];
 // A shared turn in the same path direction is ordinary following, not
 // an exclusive junction. The physical stopping envelopes control spacing.
 if(!other.parts.some(q=>sameTurn(row.p,q.p,origin))){
  const turn=paddedSweep(path,row.start,row.end,origin,attached);
  for(const cb of intervalsAgainst(other,turn,origin,otherAttached)){
   const corridor=paddedSweep(other,cb.enter,cb.exit,origin,otherAttached);
   for(const ca of intervalsAgainst(path,corridor,origin,attached)){
    if(ca.exit<row.start||ca.enter>row.end)continue;
    const za={enter:ca.enter-CROSSING_MARGIN_M,exit:ca.exit+CROSSING_MARGIN_M};
    const zb={enter:cb.enter-CROSSING_MARGIN_M,exit:cb.exit+CROSSING_MARGIN_M};
    // A proposed hold cannot sit in the passing aircraft's immediately
    // continuing corridor. Verify an extra dimension-based clearance beyond
    // the local zone (particularly opposing adjacent approaches).
    const clears=(waiting,wzone,passing,pzone,waitingAttached,passingAttached)=>{
     if(wzone.enter<0||pzone.exit>passing.length)return false;
     const shape=liveShape(livePose(waiting,wzone.enter),waiting.modelId,origin,waitingAttached);
     const pass=liveShape(livePose(passing,pzone.exit),passing.modelId,origin,passingAttached);
     const extra=2*(radius(shape)+radius(pass));
     return !hit([shape],paddedSweep(passing,Math.max(0,pzone.enter),Math.min(passing.length,pzone.exit+extra),origin,passingAttached));
    };
    zones.push({ca:za,cb:zb,clearA:clears(path,za,other,zb,attached,otherAttached),clearB:clears(other,zb,path,za,otherAttached,attached),key:row.start+":"+cb.enter+":"+ca.enter});
   }
  }
 }
 entries.set(key,zones);return zones;
}

function mappedCurveNoseHold(index,vehicle,junction,zone,passing,passingZone,origin){
 if(!index)return null;
 const point=project(junction,origin);
 // A rounded route need not pass through the graph node. Accept a line
 // only if the matching straight run actually leads to this node (or
 // directly into the rounded primitive controlled by that node).
 for(const run of straightRuns(vehicle.path,origin)){
  const delta=delta2(point,run.a),along=dot2(delta,run.u);
  if(along<0||Math.abs(cross(delta,run.u))>.5)continue;
  const control=vehicle.path.parts.find(q=>Math.abs(q.start-run.end)<EPS&&q.p.control)?.p.control;
  const reaches=along<=run.length+.5||control&&Math.hypot(...Object.values(delta2(project(control,origin),point)))<=.75;
  if(!reaches)continue;
  const h=mappedNoseHold(index,vehicle,run,along,zone,passing,passingZone,origin);
  if(h)return h;
 }
 return null;
}

function curvedCandidates(A,B,origin,junctions=null){
 const out=[],a=A.a,b=B.a;
 const add=(first,second,swap)=>{
  for(const row of first.a.path.parts){
   if(!row.p.control||row.end<first.a.s-250||row.start>first.a.s+first.horizon+120)continue;
   for(const z of turnZones(first.a.path,row,second.a.path,origin,first.a.towAttached===true,second.a.towAttached===true)){
    const ca=swap?z.cb:z.ca,cb=swap?z.ca:z.cb;
    // Need a complete release interval before either path's physical limit.
    // Incomplete/ambiguous geometry remains under physical braking only.
    if(ca.exit>a.end||cb.exit>b.end||a.s>ca.exit||b.s>cb.exit||
       ca.enter-a.s>A.horizon||cb.enter-b.s>B.horizon)continue;
    out.push({ca,cb,key:pairId(a.id,b.id)+":turn:"+first.a.id+":"+z.key,
      kind:"curve/merge",clearA:swap?z.clearB:z.clearA,clearB:swap?z.clearA:z.clearB,
      aLine:mappedCurveNoseHold(junctions,a,row.p.control,ca,b,cb,origin),bLine:mappedCurveNoseHold(junctions,b,row.p.control,cb,a,ca,origin),
      score:Math.max(0,ca.enter-a.s)+Math.max(0,cb.enter-b.s)});
   }
  }
 };
 add(A,B,false);add(B,A,true);return out;
}

// Resolve all local proposals. Mandatory braking holds are never removed.
// Optional precedence may reverse only if both aircraft can still yield.
export function resolveCrossingYields(proposals) {
 const waits=new Map(),selected=[];
 const reaches=(from,to)=>{
  const seen=new Set(),pending=[from];
  while(pending.length){
   const id=pending.pop();if(id===to)return true;
   if(seen.has(id))continue;seen.add(id);
   for(const next of waits.get(id)||[])pending.push(next);
  }
  return false;
 };
 const add=h=>{
  if(!waits.has(h.loserId))waits.set(h.loserId,new Set());
  waits.get(h.loserId).add(h.otherId);selected.push(h);
 };
 for(const options of proposals)if(options.length===1)add(options[0]);
 for(const options of proposals)if(options.length>1){
  const choice=options.find(h=>!reaches(h.otherId,h.loserId));
  if(choice)add(choice); // otherwise physical braking remains authoritative
 }
 return selected;
}
function crossingLimits(vehicles, origin, recovery=null,groundData=null) {
  const junctions=junctionHoldIndex(groundData,origin);
  const holds=new Map(), coordinated=new Set(), proposals=[];
  // Reverse movement has the same symmetric protection rectangle. Require a
  // complete verified straight corridor, including for pushback.
  const active=vehicles.filter(a=>a.path&&a.end>a.s+EPS)
    .map(a=>{
      const horizon=Math.max(180,stopping(a.v,a.path.kin.deceleration)+100);
      return {a,horizon,position:project(a.pose,origin),shape:crossingShape(a.pose,a.modelId,origin,a.towAttached===true),
        runs:straightRuns(a.path,origin).filter(row=>row.end>=a.s && row.start<=a.s+horizon+120)};
    }).sort((x,y)=>(x.a.priority??Infinity)-(y.a.priority??Infinity)||x.a.id-y.a.id);
  for (let i=0;i<active.length;i++) for (let j=i+1;j<active.length;j++) {
    const A=active[i], B=active[j], a=A.a, b=B.a;
    if (Math.hypot(A.position.x-B.position.x,A.position.y-B.position.y)>A.horizon+B.horizon+240) continue;
    const candidates=[];
    for (const x of A.runs) for (const y of B.runs) {
      const sin=cross(x.u,y.u);
      if (Math.abs(sin)<Math.sin(15*Math.PI/180)) continue;
      const d=delta2(y.a,x.a), alongA=cross(d,y.u)/sin, alongB=cross(d,x.u)/sin;
      if (alongA<0||alongA>x.length||alongB<0||alongB>y.length) continue;
      const ca=corridorInterval(x,y,alongA,A.shape,B.shape), cb=corridorInterval(y,x,alongB,B.shape,A.shape);
      if (ca.enter<x.start||cb.enter<y.start||ca.exit>x.end||cb.exit>y.end||
          ca.exit>a.end||cb.exit>b.end||a.s>ca.exit||b.s>cb.exit||
          ca.enter-a.s>A.horizon||cb.enter-b.s>B.horizon) continue;
      const key=pairId(a.id,b.id)+":"+x.start+":"+y.start;
      candidates.push({ca,cb,key,aLine:mappedNoseHold(junctions,a,x,alongA,ca,b,cb,origin),bLine:mappedNoseHold(junctions,b,y,alongB,cb,a,ca,origin),score:Math.max(0,ca.enter-a.s)+Math.max(0,cb.enter-b.s)});
    }
    // Prefer a stable existing grant when the same local conflict persists.
    // Exact straight corridors and swept turn corridors share one arbiter.
    candidates.push(...curvedCandidates(A,B,origin,junctions));
    const prior=c=>Number(!!a.crossingYields?.some(h=>h.key===c.key)||!!b.crossingYields?.some(h=>h.key===c.key));
    candidates.sort((x,y)=>prior(y)-prior(x)||x.score-y.score||x.key.localeCompare(y.key));
    const c=candidates[0];
    if (!c) continue;
    const canYield=(v,zone)=>v.s+stopping(v.v,v.path.kin.deceleration)<=zone.enter+EPS;
    const ay=c.clearA!==false&&canYield(a,c.ca), by=c.clearB!==false&&canYield(b,c.cb);
    if (!ay&&!by) continue; // existing physical braking, no fictitious clearance
    const aWasYielding=a.crossingYields?.some(h=>h.key===c.key);
    const bWasYielding=b.crossingYields?.some(h=>h.key===c.key);
    // Preserve earlier yields, then prefer forward taxi over a new pushback
    // when both can stop. Otherwise stable ready-time/ID priority applies.
    const preferA=recovery?.members.has(a.id)&&recovery.members.has(b.id)&&(a.id===recovery.leader||b.id===recovery.leader)?a.id!==recovery.leader:
      aWasYielding!==bWasYielding?!!aWasYielding:a.path.reverse!==b.path.reverse?a.path.reverse:false;
    const aHold={key:c.key,kind:c.kind||"crossing",loserId:a.id,otherId:b.id,holdAt:c.ca.enter,releaseAt:c.cb.exit,...(c.aLine??{})};
    const bHold={key:c.key,kind:c.kind||"crossing",loserId:b.id,otherId:a.id,holdAt:c.cb.enter,releaseAt:c.ca.exit,...(c.bLine??{})};
    proposals.push((preferA?[aHold,bHold]:[bHold,aHold]).filter(h=>h.loserId===a.id?ay:by));
  }
  for(const {loserId,...h} of resolveCrossingYields(proposals)){
    if(!holds.has(loserId))holds.set(loserId,[]);
    holds.get(loserId).push(h);
    coordinated.add(pairId(loserId,h.otherId));
  }
  for (const list of holds.values()) list.sort((a,b)=>a.holdAt-b.holdAt||a.otherId-b.otherId);
  return {holds,coordinated};
}

// All decisions start from the same authoritative pose snapshot. Stable
// priority by ready time and ID; each accepted step protects its complete
// travel + braking corridor against all other current braking corridors.
// Extra operational spacing beyond the mandatory aircraft boxes (game metres).
export const GROUND_FOLLOW_GAP_M=12;
// The queue buffer is directional: only aligned traffic ahead qualifies.
// Crossing/merge controllers retain their independently calculated hold
// distances. The hard physical check still includes ALL obstacles.
function alignedAhead(a,b,origin,progress){
 if(!b||a.path?.reverse||b.path?.reverse)return false;
 const other=liveShape(b.pose,b.modelId,origin,b.towAttached===true);
 // Include the actual and predicted headings, so a curved approach onto
 // the leader's straight lane can begin braking before the merge.
 return [a.pose,livePose(a.path,progress)].some(p=>{
  const headingDelta=angle(p.heading,b.pose.heading);
  if(headingDelta>25&&headingDelta<155)return false; // crossing uses its own hold margin
  const own=liveShape(p,a.modelId,origin,a.towAttached===true),d=delta2(other,own);
  return dot2(d,own.u)>0&&Math.abs(dot2(d,own.v))<Math.min(own.halfWidth,other.halfWidth);
 });
}
function alignedTrailing(a,b,origin){
 if(!b||a.path?.reverse||b.path?.reverse||angle(a.pose.heading,b.pose.heading)>15)return false;
 const own=liveShape(a.pose,a.modelId,origin,a.towAttached===true),other=liveShape(b.pose,b.modelId,origin,b.towAttached===true),d=delta2(other,own);
 return dot2(d,own.u)<-1&&Math.abs(dot2(d,own.v))<Math.min(own.halfWidth,other.halfWidth);
}
function stepWithPolicy(vehicles,origin,recovery=null,protectedCorridors=[],currentEnvelopes=null,groundData=null,cache=null){
 const index=spatialIndex(),priority=[],result=[],byId=new Map(vehicles.map(v=>[v.id,v]));
 const {holds,coordinated}=crossingLimits(vehicles,origin,recovery,groundData);
 for(const a of vehicles)index.add(a.id,currentEnvelopes?.get(a.id)??stoppingSweep(a,origin,cache),[],a.parked===true&&!a.path);
 // Only the specifically admitted departure can share a future airborne
 // final reservation. Actual aircraft stopping envelopes above have no exemption.
 for(const c of protectedCorridors)index.add(c.id,c.shapes,c.admittedIds??[],false,c.stage==="Landing final"?(c.reserveExemptIds??[]):[]);
 for(const a of [...vehicles].sort((a,b)=>(a.priority??Infinity)-(b.priority??Infinity)||a.id-b.id)){
  if(!a.path){result.push({...a,crossingYields:[],movedM:0});continue;}
  const crossingYields=holds.get(a.id)||[],crossing=crossingYields[0];
  const {path,s,v,end}=a,{acceleration:acc,deceleration:brake}=path.kin,remaining=end-s;
  if(remaining< -EPS||v<0)throw Error("Invalid live ground state");
  const min=Math.max(0,v-brake),max=Math.min(v+acc,path.reverse?4*KT:path.kin.straightKt*KT);
  const check=(w,reserve=true)=>{
   const d=travel(v,w,brake),next=s+d,stop=next+stopping(w,brake);
   const cap=speedLimit(path,next,end),energyTolerance=1e-7;
   // Compare squared speeds: maximum braking preserves the same kinetic
   // energy margin to a downstream constraint. A fixed speed tolerance
   // grows in energy when entering the constraint and can become infeasible
   // at the following tick. Only roundoff is tolerated.
   if(stop>end+EPS||w*w>cap*cap+energyTolerance)return {ok:false,reason:"path speed / stop limit",d,next,cap,stop};
   // A one-second step can span a short primitive. Check its actual
   // entry/exit speeds too, not just the speed at the final position.
   if(d>EPS){
    const slope=(w*w-v*v)/d;
    for(let i=firstPart(path,s);i<path.parts.length;i++){
     const row=path.parts[i];if(row.start>=next)break;
     const lo=Math.max(s,row.start),hi=Math.min(next,row.end);if(hi-lo<=EPS)continue;
     const peak=Math.max(v*v+slope*(lo-s),v*v+slope*(hi-s));
     if(peak>row.p.cap*row.p.cap+energyTolerance)return {ok:false,reason:"path speed / stop limit",d,next,cap:row.p.cap,stop};
    }
   }
   if(crossing&&stop>crossing.holdAt+EPS)return {ok:false,reason:crossing.holdLine?"Hold short of "+(crossing.holdLine.crossingRefs.join("/")||"junction "+crossing.holdLine.nodeId):crossing.kind==="curve/merge"?"Yield at curve / merge":"Yield at crossing",blocker:crossing.otherId,d,next};
   const shapes=sweep(path,s,Math.min(end,stop),origin,true,a.towAttached===true,cache);
   // Hard swept boxes always include their 5m margins, even behind.
   let blocker=index.blocker(a.id,shapes,null,a.towParkedClearance===true);
   // Preserve the existing numerical reserve for all potential conflicts
   // except the optional rearward margin of a clearly aligned follower.
   // Their mandatory actual stopping envelopes were checked above.
   if(reserve&&blocker==null){
    const padded=shapes.map(r=>({...r,halfLength:r.halfLength+.35,halfWidth:r.halfWidth+.35}));
    blocker=index.blocker(a.id,padded,id=>alignedTrailing(a,byId.get(id),origin),a.towParkedClearance===true,true);
   }
   if(reserve&&blocker==null&&d>EPS){
    const future=sweep(path,Math.min(end,stop),Math.min(end,stop+GROUND_FOLLOW_GAP_M),origin,true,a.towAttached===true,cache);
    blocker=index.blocker(a.id,future,id=>!alignedAhead(a,byId.get(id),origin,Math.min(end,stop+GROUND_FOLLOW_GAP_M)),a.towParkedClearance===true);
   }
   if(reserve&&blocker==null)for(const p of priority){if(p.id!==a.id&&!coordinated.has(pairId(a.id,p.id))&&angle(a.pose.heading,p.heading)>40&&angle(a.pose.heading,p.heading)<140&&hit(shapes,p.shapes)){blocker=p.id;break;}}
   return {ok:blocker==null,blocker,shapes,d,next,reason:blocker==null?null:"aircraft protection area"};
  };
  if(remaining<=.05&&v<.001&&remaining>=stopping(v,brake)-EPS&&(!crossing||crossing.holdAt>=end)){
   // Finish the final centimetres with a bounded brake-to-stop + triangular
   // crawl inside this step, rather than snapping to the end of the path.
   const rest=Math.max(0,remaining-stopping(v,brake)),peak=Math.sqrt(2*rest/(1/acc+1/brake));
   const duration=v/brake+peak/acc+peak/brake,shapes=sweep(path,s,end,origin,true,a.towAttached===true,cache);
   if(duration<=1&&index.blocker(a.id,shapes,null,a.towParkedClearance===true)==null){index.add(a.id,shapes);result.push({...a,crossingYields,s:end,v:0,pose:livePose(path,end,0),movedM:Math.max(0,remaining),complete:true,reason:null,blocker:null});continue;}
  }
  let w=max,c=check(w);
  if(!c.ok){
   const limited=c;let lo=min,hi=max,low=check(lo,false);
   if(!low.ok){
    if(v>EPS){
     const other=byId.get(low.blocker),corridor=protectedCorridors.find(c=>c.id===low.blocker);
     const diagnostics={pose:a.pose,modelId:a.modelId,other:other?{id:other.id,modelId:other.modelId,pose:other.pose,s:other.s,v:other.v,end:other.end,hasPath:!!other.path}:null,corridor: corridor?{id:corridor.id,stage:corridor.stage,key:corridor.key}:null,overlapsCurrentEnvelope:!!(other&&low.shapes&&hit(low.shapes,currentEnvelopes?.get(other.id)??stoppingSweep(other,origin)))};
     throw Error("Braking envelope invariant failed for aircraft "+a.id+" ("+low.reason+", blocker "+low.blocker+", s "+s+", v "+v+", hold "+crossing?.holdAt+", cap "+low.cap+", stop "+low.stop+", end "+end+") "+JSON.stringify(diagnostics));
    }
    // Initial parked box overlaps are diagnostics, not permission to move.
    result.push({...a,crossingYields,v:0,movedM:0,blocker:low.blocker??limited.blocker??null,reason:low.reason||limited.reason,complete:false});continue;
   }
   for(let i=0;i<16;i++){const m=(lo+hi)/2,z=check(m);if(z.ok){lo=m;low=z;}else hi=m;}
   w=lo;c={...low,reason:limited.reason,blocker:limited.blocker??null};
  }
  index.add(a.id,c.shapes);
  // Fallback for non-coordinated geometry only. Do not claim a lead corridor if
  // any other current stopping envelope already occupies it; no junction ID.
  if(c.d>.01&&w>.1){const ahead=sweep(path,s,Math.min(end,c.next+stopping(w,brake)+35),origin,true,a.towAttached===true,cache);if(index.blocker(a.id,ahead,null,a.towParkedClearance===true)==null)priority.push({id:a.id,heading:a.pose.heading,shapes:ahead});}
  const complete=end-c.next<=EPS&&w<=EPS;
  result.push({...a,crossingYields,s:c.next,v:w,pose:livePose(path,c.next,w),movedM:c.d,complete,reason:complete?null:c.reason,blocker:complete?null:c.blocker});
 }
 return result;
}

// Full current stopping envelopes remain the physical authority, even in a
// recovery trial. No teleport, reverse motion, or removal of mandatory holds.
export function recoveryCorridorClear(vehicle,vehicles,origin,to,protectedCorridors=[],currentEnvelopes=null){
 if(!vehicle.path||!Number.isFinite(to)||to<=vehicle.s||to>vehicle.end+EPS)return false;
 const shapes=paddedSweep(vehicle.path,vehicle.s,to,origin,vehicle.towAttached===true);
 return vehicles.every(v=>v.id===vehicle.id||!hit(shapes,currentEnvelopes?.get(v.id)??stoppingSweep(v,origin)))&&
  protectedCorridors.every(c=>c.id===vehicle.id||c.admittedIds?.includes(vehicle.id)||!hit(shapes,c.shapes));
}
export function groundStepCycles(choices){
 return stoppedWaitCycles(choices.map(v=>({id:v.id,active:!!v.path&&!v.complete,stopped:v.v<=EPS&&v.movedM<=EPS,blocker:v.blocker})));
}
export function stepLiveGround(vehicles,origin,protectedCorridors=[],groundData=null,reuseStableSweeps=true){
 // Transient trial diagnostics are not input policy, even for direct callers.
 vehicles=vehicles.map(({deadlockRecovery,recoveryMembers,...v})=>v);
 // One immutable set of actual braking envelopes per input tick. Recovery
 // trials change priority only, never the input poses, paths or speeds.
 const cache=reuseStableSweeps?new WeakMap():null;
 const currentEnvelopes=new Map(vehicles.map(v=>[v.id,stoppingSweep(v,origin,cache)]));
 const baseline=stepWithPolicy(vehicles,origin,null,protectedCorridors,currentEnvelopes,groundData,cache),cycles=groundStepCycles(baseline);
 if(!cycles.length)return baseline;
 const candidates=[...vehicles].sort((a,b)=>(a.priority??Infinity)-(b.priority??Infinity)||a.id-b.id);
 // At most one successful recovery per second; cap trial count even at hubs.
 let attempts=0;
 for(const cycle of cycles){
  const members=new Set(cycle);
  // A trial is legal only for aircraft already stationary in the input.
  if(!cycle.every(id=>vehicles.some(v=>v.id===id&&v.path&&v.v<=EPS)))continue;
  for(const a of candidates){
   if(!members.has(a.id)||attempts>=4)continue;
   const until=Math.min(a.end,a.s+Math.max(60,2*radius(liveShape(a.pose,a.modelId,origin,a.towAttached===true))));
   if(!recoveryCorridorClear(a,vehicles,origin,until,protectedCorridors,currentEnvelopes))continue;
   attempts++;
   const retry=stepWithPolicy(vehicles,origin,{members,leader:a.id},protectedCorridors,currentEnvelopes,groundData,cache);
   const moved=retry.find(v=>v.id===a.id);
   if(moved?.movedM>.02&&!groundStepCycles(retry).some(c=>c.includes(a.id))){
    return retry.map(v=>v.id===a.id?{...v,deadlockRecovery:"priority",recoveryMembers:cycle}:v);
   }
  }
 }
 return baseline;
}

export function liveStoppingShapes(vehicle,origin){return stoppingSweep(vehicle,origin);}
export function liveShapesConflict(a,b){return hit(a,b);}

// Geometric preflight against stationary aircraft only, not a second engine.
// Stable swept curve bins and combined apron towing clearance match the legacy live controller;
// conservatively include its optional numerical reserve for the entire path.
export function parkedTowObstruction(paths,obstacles,origin){
 if(!obstacles.length)return null;
 const index=spatialIndex();
 for(const a of obstacles)index.add(a.id,[liveShape(a.pose,a.modelId,origin)],[],true);
 for(const path of paths)for(const row of path.parts){
  const shapes=liveSweep(path,row.start,row.end,origin,true,true).map(r=>({...r,halfLength:r.halfLength+.35,halfWidth:r.halfWidth+.35}));
  const blocker=index.blocker(null,shapes,null,true);if(blocker!=null)return blocker;
 }
 return null;
}

 // Static spatial reservation for the compatibility dispatcher. The caller
 // retains this index for an immutable route; no per-second full-route scan.
export function createGroundShapeIndex(shapes){
 const index=spatialIndex();index.add("reserved",shapes);
 return {conflicts:other=>index.blocker(null,other)!=null};
}
