import {holdEntries} from "./groundHolds.js";
// FlightOps simulation-only prospective runway reservation. NOT operational ATC.
// Conservative single occupancy, including mapped crossings and known final approach.
import {planAtLevel} from "./flightPerformance.js";
import {buildGroundPlan,withRunwayHold} from "./groundMovement.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {distance,interpolate} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
export const RUNWAY_BUFFER_MS=60000;
const END=/^(0[1-9]|[12][0-9]|3[0-6])([LRC]?)$/;
export function physicalRunway(ident){
 const m=String(ident||"").toUpperCase().match(END);if(!m)return null;
 const n=String((Number(m[1])+17)%36+1).padStart(2,"0"),side=m[2]==="L"?"R":m[2]==="R"?"L":m[2];
 return [m[0],n+side].sort().join("/");
}
const packCache=new WeakMap();
function mappedRunways(data){
 if(!data)return [];
 if(packCache.has(data))return packCache.get(data);
 const rows=(data.features||[]).filter(f=>f.kind==="runway"&&!f.area&&f.geometry?.length>=2).flatMap(f=>{
  const keys=[...new Set(String(f.ref||"").toUpperCase().split(/[\s/;,]+/).map(physicalRunway).filter(Boolean))];
  if(keys.length!==1)return [];
  return [{key:keys[0],nodes:new Set(f.nodeIds||[]),a:{lat:f.geometry[0].lat,lng:f.geometry[0].lon},b:{lat:f.geometry.at(-1).lat,lng:f.geometry.at(-1).lon}}];
 });
 // Include directly connected intersecting runways as shared conflict resources.
 // No inference of intersection from runway name alone.
 for(const row of rows)row.resources=[...new Set([row.key,...rows.filter(other=>other!==row&&[...row.nodes].some(n=>other.nodes.has(n))).map(other=>other.key)])].sort();
 packCache.set(data,rows);return rows;
}
const point=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
function projectedBounds(points,a,b){
 if(!point(a)||!point(b)||points.some(p=>!point(p)))return null;
 const dx=(b.lng-a.lng)*111195*Math.cos(a.lat*Math.PI/180),dy=(b.lat-a.lat)*111195,len=Math.hypot(dx,dy);if(len<1)return null;
 const coords=points.map(p=>{const x=(p.lng-a.lng)*111195*Math.cos(a.lat*Math.PI/180),y=(p.lat-a.lat)*111195;return [(x*dx+y*dy)/len,(-x*dy+y*dx)/len];});
 return {len,x0:Math.min(...coords.map(p=>p[0])),x1:Math.max(...coords.map(p=>p[0])),y0:Math.min(...coords.map(p=>p[1])),y1:Math.max(...coords.map(p=>p[1]))};
}
function groundPrimitives(g,arrival){
 const plan=arrival?buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version,g.dynamicsVersion??0):buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,g.runwayHold??null);
 const control=arrival?null:g.trafficControl;
 const toActual=t=>control&&t>control.pushMs?control.pushMs+(t-control.pushMs)*100/control.scale:t;
 const collect=(p,offset)=>p.segments.flatMap(s=>{
  if(!s.p)return [{start:toActual(offset+s.start*1000),end:toActual(offset+s.end*1000),points:[s.a,s.b],extra:0}];
  // Use 1s swept subwindows. A stationary hold reserves its actual stop only,
  // and a long straight primitive does not reserve the far end prematurely.
  const n=s.v0===0&&s.v1===0&&!s.pivot?1:Math.max(1,Math.ceil(s.end-s.start)),rows=[];
  for(let i=0;i<n;i++){
   const a=s.start+(s.end-s.start)*i/n,b=s.start+(s.end-s.start)*(i+1)/n,mid=(a+b)/2;
   const q=smoothGroundPosition({segments:[s],durationMs:Math.ceil(s.end*1000)},mid*1000);
   rows.push({start:toActual(offset+a*1000),end:toActual(offset+b*1000),points:[q],extra:Math.max(s.v0,s.v1)*(b-a)/2+1});
  }return rows;
 });
 return plan.forward?[...(plan.reverse?collect(plan.reverse,0):[]),...collect(plan.forward,plan.reverse?.durationMs||0)]:collect(plan,0);
}
function groundWindows(g,arrival,runway,airport,data,start){
 if(!g||g.blocked||!Number.isFinite(g.durationMs))return [];
 const own=physicalRunway(runway?.ident),rows=mappedRunways(data),nodes=new Set((g.taxiRoute?.edges||[]).flatMap(e=>e.split(":").map(Number)));
 const selected=rows.filter(r=>r.key===own||[...r.nodes].some(n=>nodes.has(n)));
 if(own&&!selected.some(r=>r.key===own))selected.push({key:own,resources:[own],a:runway.threshold,b:runway.opposite});
 let primitives=null;try{primitives=groundPrimitives(g,arrival);}catch{}
 const aircraft=getAircraft(g.modelId),radius=Number.isFinite(aircraft?.lengthM)&&Number.isFinite(aircraft?.wingspanM)?Math.hypot(aircraft.lengthM,aircraft.wingspanM)/2:60;
 // Width unavailable in normalized packages. 30m half-width + swept aircraft
 // radius + 10m game margin; a bounding-box test is deliberately conservative.
 const margin=30+radius+10;
 return selected.map(row=>{
  const hits=(primitives||[]).filter(s=>{const b=projectedBounds(s.points,row.a,row.b);return b&&b.x1>=-margin-(s.extra||0)&&b.x0<=b.len+margin+(s.extra||0)&&b.y1>=-margin-(s.extra||0)&&b.y0<=margin+(s.extra||0);});
  // Unknown/unmatched geometry reserves the whole ground interval, never
  // assumes that the aircraft has cleared a runway.
  const lo=hits.length?Math.max(0,Math.floor(hits[0].start)):0,hi=hits.length?Math.min(g.durationMs,Math.ceil(hits.at(-1).end)):g.durationMs;
  return {airportId:airport.id,runway:row.key,resources:row.resources,start:start+lo,end:start+Math.max(lo+1,hi),kind:row.key===own?(arrival?"Runway exit":"Line-up"):"Crossing"};
 });
}
function resourceFor(data,ident){const key=physicalRunway(ident);return {runway:key,resources:mappedRunways(data).find(r=>r.key===key)?.resources||[key]};}
export function flightRunwayWindows(f,ground={},performance=null){
 if(f.aircraftId==null||!f.runwayPlan||!f.motionProfile)return [];
 const perf=performance||planAtLevel(f.origin,f.destination,f.motionProfile.modelId,f.runwayPlan,f.motionProfile.cruiseFt,f.motionProfile.version,f.groundArrival);
 if(!perf)return [];
 const dep=f.runwayPlan.departure,arr=f.runwayPlan.arrival,depData=ground[f.origin.id],arrData=ground[f.destination.id],airStart=f.departure+(f.groundDeparture?.durationMs||0),arrStart=airStart+perf.durationMs;
 const result=[...groundWindows(f.groundDeparture,false,dep,f.origin,depData,f.departure),...groundWindows(f.groundArrival,true,arr,f.destination,arrData,arrStart)];
 const takeoff=perf.segments.find(s=>s.phase==="Takeoff");
 if(dep&&takeoff&&physicalRunway(dep.ident))result.push({airportId:f.origin.id,...resourceFor(depData,dep.ident),start:airStart+Math.floor(takeoff.start*1000),end:airStart+Math.ceil(takeoff.end*1000)+RUNWAY_BUFFER_MS,kind:"Takeoff"});
 const final=perf.segments.find(s=>s.phase==="Final"&&s.stage==="Stabilized final")||perf.segments.find(s=>s.phase==="Final");
 const landing=perf.segments.filter(s=>s.phase==="Landing").at(-1);
 if(arr&&landing&&physicalRunway(arr.ident))result.push({airportId:f.destination.id,...resourceFor(arrData,arr.ident),start:airStart+Math.floor((final?.start??landing.start)*1000),end:airStart+Math.ceil(landing.end*1000)+10000,kind:"Arrival"});
 return result.filter(w=>w.end>w.start);
}
export function runwayConflict(candidate,committed){
 for(const a of candidate)for(const b of committed)if(a.airportId===b.airportId&&a.start<b.end&&a.end>b.start&&a.resources.some(x=>b.resources.includes(x)))return {candidate:a,committed:b};
 return null;
}
export function createRunwayPlanner(ground={}){
 const cache=new WeakMap();
 const windows=f=>{if(!cache.has(f))cache.set(f,flightRunwayWindows(f,ground));return cache.get(f);};
 return {check(f,flights,performance=null,airportId=null){
  const wanted=flightRunwayWindows(f,ground,performance).filter(w=>airportId==null||w.airportId===airportId);
  if(!wanted.length)return null;
  const ids=new Set(wanted.map(w=>w.airportId)),min=Math.min(...wanted.map(w=>w.start)),max=Math.max(...wanted.map(w=>w.end));
  for(const other of flights){
   if(other.aircraftId==null||other.departure>=max||other.arrival+RUNWAY_BUFFER_MS<min||!ids.has(other.origin.id)&&!ids.has(other.destination.id))continue;
   const hit=runwayConflict(wanted,windows(other));if(hit)return hit;
  }
  return null;
 }};
}

 // Choose a derived simulation hold on a straight mapped approach, not a surveyed
 // holding position. No invented taxi link; refuse unknown geometry or tight junctions.
 export function findRunwayHoldPoint(g,runway,data){
  if(g?.version!==4||g.trafficControl||!data?.graph||!g.taxiRoute?.edges?.length)return null;
  const rows=mappedRunways(data),own=rows.find(r=>r.key===physicalRunway(runway?.ident));
  if(!own)return null;
  const model=getAircraft(g.modelId);
  if(!Number.isFinite(model?.lengthM)||!Number.isFinite(model?.wingspanM))return null;
  const radius=Math.hypot(model.lengthM,model.wingspanM)/2,margin=30+radius+10;
  const plan=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0);
  const parts=[...new Set(plan.forward.segments.map(s=>s.p))],routeEdges=new Set(g.taxiRoute.edges),nodes=data.graph.nodes;
  const degree=new Map(),edges=[];
  for(const e of data.graph.edges){
   if(!["taxiway","taxilane"].includes(e.kind)||!nodes[e.from]||!nodes[e.to])continue;
   for(const [a,b] of [[e.from,e.to],[e.to,e.from]]){if(!degree.has(a))degree.set(a,new Set());degree.get(a).add(b);}
   const key=Number(e.from)<Number(e.to)?e.from+":"+e.to:e.to+":"+e.from;
   if(routeEdges.has(key))edges.push([{lat:nodes[e.from].lat,lng:nodes[e.from].lon},{lat:nodes[e.to].lat,lng:nodes[e.to].lon}]);
  }
  const junctions=[...degree].filter(([id,adj])=>adj.size>=3).map(([id])=>({lat:nodes[id].lat,lng:nodes[id].lon}));
  for(let i=parts.length-1;i>=0;i--){
   const p=parts[i];if(p.control||p.phase!=="Taxi-out"||p.length<8)continue;
   for(const fraction of [.75,.5,.25]){
    if(holdEntries(g.runwayHold).some(h=>h.partIndex===i&&h.fraction===fraction&&h.kind!=="runway"))continue;
    const pos=interpolate(p.a,p.b,fraction),b=projectedBounds([pos],own.a,own.b);
    if(!b||Math.abs(b.y0)>450||b.x0< -100||b.x0>b.len+100)continue;
    if(rows.some(r=>{const q=projectedBounds([pos],r.a,r.b);return !q||q.x0>=-margin&&q.x0<=q.len+margin&&Math.abs(q.y0)<=margin+5;}))continue;
    if(!edges.some(([a,b])=>{const q=projectedBounds([pos],a,b);return q&&q.x0>=0&&q.x0<=q.len&&Math.abs(q.y0)<=2;}))continue;
    if(junctions.some(n=>distance(pos,n)*1852<model.lengthM/2+12))continue;
    return {partIndex:i,fraction,position:pos};
   }
  }
  return null;
 }
 export function planRunwayHold(f,flights,performance,planner,data){
  const g=f.groundDeparture,first=planner.check(f,flights,performance,f.origin.id);
  if(!first)return g;
  if(!["Line-up","Takeoff"].includes(first.candidate.kind))return null;
  const point=findRunwayHoldPoint(g,f.runwayPlan.departure,data);if(!point)return null;
  // Try the same mapped route with a smooth stop; move the complete downstream
  // reservation (including takeoff and arrival ETA), not the off-block time.
  let wait=Math.max(1000,Math.ceil(first.committed.end-first.candidate.start)+1000);
  for(let i=0;i<8;i++){
   let candidate;try{candidate=withRunwayHold(g,point.partIndex,point.fraction,wait);}catch{return null;}
   const plan=buildGroundPlan(candidate.points,candidate.speedKt,candidate.version,candidate.modelId,candidate.departure,candidate.dynamicsVersion??0,candidate.runwayHold);
   const stop=plan.forward.segments.find(s=>s.phase==="Hold short"&&s.holdPartIndex===point.partIndex&&s.holdFraction===point.fraction);
   if(!stop||f.departure+(plan.reverse?.durationMs||0)+stop.start*1000>first.candidate.start+2)return null;
   const stopEnd=f.departure+(plan.reverse?.durationMs||0)+stop.end*1000;
   const hit=planner.check({...f,groundDeparture:candidate},flights,performance,f.origin.id);
   if(!hit)return candidate;
   if(hit.candidate.start<stopEnd-2||!["Line-up","Takeoff"].includes(hit.candidate.kind))return null;
   wait+=Math.max(1000,Math.ceil(hit.committed.end-hit.candidate.start)+1000);
  }
  return null;
 }
