import {holdEntries,MAX_GROUND_HOLDS} from "./groundHolds.js";
// Simulation-only prospective mapped junction reservations. Committed trajectories remain immutable.
import {buildGroundPlan,withRunwayHold} from "./groundMovement.js";
import {buildSmoothGroundPlan} from "./smoothGroundMotion.js";
import {getAircraft} from "./aircraft.js";
import {distance,interpolate} from "./runwayPlanning.js";
const key=(a,b)=>Number(a)<Number(b)?a+":"+b:b+":"+a;
const pos=n=>({lat:n.lat,lng:n.lon});
const valid=n=>Number.isFinite(n?.lat)&&Number.isFinite(n?.lon);
const xy=(p,o)=>[((p.lng-o.lng+540)%360-180)*111195*Math.cos(o.lat*Math.PI/180),(p.lat-o.lat)*111195];
const metres=(a,b)=>distance(a,b)*1852;
function pointSegment(p,a,b){
 const [x,y]=xy(a,p),[u,v]=xy(b,p),dx=u-x,dy=v-y,l=dx*dx+dy*dy;
 const t=l?Math.max(0,Math.min(1,-(x*dx+y*dy)/l)):0;
 return Math.hypot(x+t*dx,y+t*dy);
}
function boxNear(p,points,r){
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
 for(const q of points){const [x,y]=xy(q,p);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
 return Math.hypot(Math.max(0,x0,-x1),Math.max(0,y0,-y1))<=r;
}
const indexCache=new WeakMap();
function index(data){
 if(!data?.graph?.nodes||!Array.isArray(data.graph.edges))return null;
 if(indexCache.has(data))return indexCache.get(data);
 const nodes=data.graph.nodes,adj=new Map(),edges=new Map();
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind)||!valid(nodes[e.from])||!valid(nodes[e.to]))continue;
  for(const [a,b] of [[e.from,e.to],[e.to,e.from]]){const id=String(a);if(!adj.has(id))adj.set(id,new Set());adj.get(id).add(String(b));}
  edges.set(key(e.from,e.to),[pos(nodes[e.from]),pos(nodes[e.to])]);
 }
 const standJoins=new Set((data.features||[]).filter(f=>f.simulationThrough||f.simulationLeadInGapM!=null).flatMap(f=>f.simulationThrough?[f.simulationThrough.arrivalNodeId,f.simulationThrough.departureNodeId]:[f.nodeIds.at(-1)]).map(String));
 const junctions=[...adj].filter(([id,n])=>n.size>=3||standJoins.has(id)).map(([id])=>({id,point:pos(nodes[id])}));
 const runways=(data.features||[]).filter(f=>f.kind==="runway"&&!f.area&&f.geometry?.length>=2).flatMap(f=>f.geometry.slice(1).map((b,i)=>[pos(f.geometry[i]),pos(b)]));
 const result={junctions,edges,runways};indexCache.set(data,result);return result;
}
const radius=g=>{const a=getAircraft(g.modelId);return Number.isFinite(a?.lengthM)&&Number.isFinite(a?.wingspanM)?Math.hypot(a.lengthM,a.wingspanM)/2+10:60;};
function planFor(g,arrival){
 return arrival?buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version,g.dynamicsVersion??0):buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,g.runwayHold??null);
}
export function groundPrimitives(g,arrival){
 const plan=planFor(g,arrival),control=arrival?null:g.trafficControl;
 const actual=t=>control&&t>control.pushMs?control.pushMs+(t-control.pushMs)*100/control.scale:t;
 const collect=(p,offset,reverse=false)=>p.segments.map(s=>{
  const q=s.p;
  // A quadratic lies in its control hull. Straight primitives can be clipped
  // to actual acceleration/coast/braking segments, including a stationary hold.
  const points=q?(q.control?[q.a,q.control,q.b]:[interpolate(q.a,q.b,s.from/q.length),interpolate(q.a,q.b,s.to/q.length)]):[s.a,s.b];
  return {points,reverse,start:Math.max(0,Math.floor(actual(offset+s.start*1000))-1000),end:Math.min(g.durationMs,Math.ceil(actual(offset+s.end*1000))+1000)};
 });
 return plan.forward?[...(plan.reverse?collect(plan.reverse,0,true):[]),...collect(plan.forward,plan.reverse?.durationMs||0)]:collect(plan,0);
}
const windowsCache=new WeakMap();
// Each window is relative to off-block / taxi-in start. Include reverse
// pushback and separate visits instead of reserving a complete route.
export function junctionWindows(g,data,arrival=false){
 if(!g||g.blocked||!g.taxiRoute?.edges?.length||!Number.isFinite(g.durationMs))return [];
 const idx=index(data);if(!idx)return [];
 let cache=windowsCache.get(g);if(!cache){cache=new WeakMap();windowsCache.set(g,cache);}
 const prior=cache.get(data);if(prior&&prior.arrival===arrival)return prior.windows;
 let segments;try{segments=groundPrimitives(g,arrival);}catch{return [];}
 const r=radius(g),windows=[],routePoints=segments.flatMap(s=>s.points);
 if(!routePoints.length)return [];
 const lats=routePoints.map(p=>p.lat),lo=Math.min(...lats)-r/110000,hi=Math.max(...lats)+r/110000;
 for(const node of idx.junctions){
  if(node.point.lat<lo||node.point.lat>hi||!boxNear(node.point,routePoints,r))continue;
  let active=null;
  for(const s of segments){
   if(!boxNear(node.point,s.points,r)||s.end<=s.start)continue;
   if(active&&s.start<=active.end)active.end=Math.max(active.end,s.end);
   else{active={node:node.id,start:s.start,end:s.end};windows.push(active);}
  }
 }
 windows.sort((a,b)=>a.start-b.start||a.node.localeCompare(b.node)||a.end-b.end);
 cache.set(data,{arrival,windows});return windows;
}
export function junctionConflict(wanted,committed){
 let first=null;
 for(const a of wanted)for(const b of committed){
  if(a.node!==b.node||a.start>=b.end||a.end<=b.start)continue;
  if(!first||a.start<first.candidate.start||a.start===first.candidate.start&&b.end>first.committed.end)first={candidate:a,committed:b};
 }
 return first;
}
export function createJunctionPlanner(ground={}){
 return {check(g,start,airportId,aircraftId,flights,arrival=false){
  const data=ground[airportId];
  if(!data||!Number.isFinite(start)||!g)return null;
  const wanted=junctionWindows(g,data,arrival).map(w=>({...w,start:w.start+start,end:w.end+start}));
  if(!wanted.length)return null;
  let first=null;
  for(const f of flights||[]){
   if(f.aircraftId==null||f.aircraftId===aircraftId)continue;
   for(const [a,p,t,inbound] of [[f.origin,f.groundDeparture,f.departure,false],[f.destination,f.groundArrival,f.arrival-(f.groundArrival?.durationMs||0),true]]){
    if(a?.id!==airportId||!p||p.blocked||!Number.isFinite(t)||t>=start+g.durationMs||t+p.durationMs<=start)continue;
    const hit=junctionConflict(wanted,junctionWindows(p,data,inbound).map(w=>({...w,start:w.start+t,end:w.end+t})));
    if(hit&&(!first||hit.candidate.start<first.candidate.start||hit.candidate.start===first.candidate.start&&hit.committed.end>first.committed.end))first=hit;
   }
  }
  return first;
 }};
}
// Select a mapped straight segment upstream of the first conflict.
// No stopping on a runway, in a junction or on an invented connector.
export function junctionHoldPoints(g,data,beforeMs,footprints=false){
 if(g?.version!==4||g.trafficControl)return [];
 const idx=index(data);if(!idx)return [];
 const plan=planFor({...g,runwayHold:null},false),current=planFor(g,false),reverse=current.reverse?.durationMs||0,r=radius(g),parts=[...new Set(plan.forward.segments.map(s=>s.p))];
 const mapped=(g.taxiRoute?.edges||[]).map(e=>idx.edges.get(e)).filter(Boolean);
 const result=[];
 for(let i=parts.length-1;i>=0;i--){
  const p=parts[i];if(p.control||p.phase!=="Taxi-out"||p.length<8)continue;
  const begin=current.forward.segments.find(s=>s.p.sourcePartIndex===i)?.start*1000+reverse;
  if(!Number.isFinite(begin))continue;
  if(begin>beforeMs)continue;
  for(const fraction of [.75,.5,.25]){
   if(holdEntries(g.runwayHold).some(h=>h.partIndex===i&&h.fraction===fraction&&h.kind!=="junction"))continue;
   const point=interpolate(p.a,p.b,fraction);
   if(!mapped.some(([a,b])=>pointSegment(point,a,b)<=2))continue;
   if(!footprints&&idx.junctions.some(n=>metres(point,n.point)<=r+15))continue;
   if(idx.runways.some(([a,b])=>pointSegment(point,a,b)<=r+35))continue;
   result.push({partIndex:i,fraction});
   if(result.length>=24)return result;
  }
 }
 return result;
}
export function planJunctionHold(g,start,airportId,aircraftId,flights,planner,data){
 let current=g;
 // Every iteration checks the complete revised trajectory, never only the next
 // junction. Progress is bounded; a failed plan leaves the committed flights intact.
 for(let round=0;round<MAX_GROUND_HOLDS+2;round++){
  const first=planner.check(current,start,airportId,aircraftId,flights);
  if(!first)return current;
  if(first.unsupported)return null;
  let advanced=null;
  for(const point of junctionHoldPoints(current,data,first.candidate.start-start,planner.footprints===true)){
   let wait=Math.max(1000,Math.ceil(first.committed.end-first.candidate.start)+1000);
   for(let i=0;i<4;i++){
    let candidate;try{candidate=withRunwayHold(current,point.partIndex,point.fraction,wait,"junction");}catch{break;}
    const plan=planFor(candidate,false),stop=plan.forward.segments.find(s=>s.phase==="Hold short"&&s.holdPartIndex===point.partIndex&&s.holdFraction===point.fraction);
    const offset=start+(plan.reverse?.durationMs||0);
    if(!stop)break;
    const hit=planner.check(candidate,start,airportId,aircraftId,flights);
    if(!hit)return candidate;
    if(hit.unsupported)break;
    if(hit.candidate.start<offset+stop.end*1000-2)break;
    if(hit.candidate.node!==first.candidate.node||hit.committed.start!==first.committed.start||hit.committed.end!==first.committed.end){advanced=candidate;break;}
    wait+=Math.max(1000,Math.ceil(hit.committed.end-hit.candidate.start)+1000);
   }
   if(advanced)break;
  }
  if(!advanced)return null;
  current=advanced;
 }
 return planner.check(current,start,airportId,aircraftId,flights)?null:current;
}
