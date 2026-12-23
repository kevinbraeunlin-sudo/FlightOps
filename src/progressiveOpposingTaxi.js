// Ground-only coordination of verified opposite-direction taxi segments.
// No new runway ownership, path changes, timers or physical safety bypass.
// A planned arrival may prevent a relevant outbound from entering a
// single-lane conflict; the actual arrival's progress releases the hold.
import {liveGroundPath,livePose,liveShape,liveSweep,liveStoppingShapes,liveShapesConflict} from "./liveAircraftGround.js";
import {liveGroundPreviewPath} from "./liveGroundPreviewPath.js";
import {projectAirportMetres,footprintRadius} from "./aircraftFootprints.js";
import {standReleaseArrivalETA} from "./progressiveStandRelease.js";
const LEAD_MS=15*60000,EPS=1e-6;
const graphCache=new WeakMap(),forecastCache=new WeakMap();
function graphEdges(data){
 let keys=graphCache.get(data);if(keys)return keys;
 keys=new Set();
 for(const e of data.graph?.edges??[]){
  if(!["taxiway","taxilane"].includes(e.kind)||!data.graph.nodes[e.from]||!data.graph.nodes[e.to])continue;
  const dir=String(e.oneway??"").toLowerCase();
  if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;
  if(dir!=="-1")keys.add(e.from+":"+e.to);
  if(!["yes","1","true"].includes(dir))keys.add(e.to+":"+e.from);
 }
 graphCache.set(data,keys);return keys;
}
const reversed=e=>{const [a,b]=e.split(":");return b+":"+a;};
function sharedBlocks(inbound,outbound,allowed){
 const against=new Set(outbound.filter(e=>allowed.has(e)).map(reversed)),blocks=[];
 let current=null;
 for(const e of inbound){
  if(!allowed.has(e)||!against.has(e)){current=null;continue;}
  const [a,b]=e.split(":");
  if(!current||current.to!==a){current={from:a,to:b,edges:[e]};blocks.push(current);}
  else{current.to=b;current.edges.push(e);}
 }
 return blocks;
}
// Exact mapped node at a primitive endpoint or its rounded control point.
// Ambiguous/repeated positions do not establish a clearance interval.
function nodeSpan(path,node,origin){
 if(!node||!Number.isFinite(node.lat)||!Number.isFinite(node.lon))return null;
 const p=projectAirportMetres({lat:node.lat,lng:node.lon},origin);
 const matches=q=>{const v=projectAirportMetres(q,origin);return Math.hypot(p.x-v.x,p.y-v.y)<=.3;};
 const spans=[];
 for(const row of path.parts){
  if(matches(row.p.a))spans.push([row.start,row.start]);
  if(row.p.control&&matches(row.p.control))spans.push([row.start,row.end]);
  if(matches(row.p.b))spans.push([row.end,row.end]);
 }
 if(!spans.length)return null;
 spans.sort((a,b)=>a[0]-b[0]);let lo=spans[0][0],hi=spans[0][1];
 for(const [a,b] of spans.slice(1)){if(a>hi+.5)return null;hi=Math.max(hi,b);}
 return {lo,hi};
}
function forecastPath(data,p){
 let cache=forecastCache.get(data);if(!cache){cache=new Map();forecastCache.set(data,cache);}
 const key=p.modelId+":"+JSON.stringify(p.taxiPoints);
 if(cache.has(key))return cache.get(key);
 let path=null;try{path=liveGroundPath(p.taxiPoints,p.modelId,22.5);}catch{}
 if(cache.size>=64)cache.delete(cache.keys().next().value);
 cache.set(key,path);return path;
}
function inboundPlan(data,origin,t,r,v,now){
 const g=r?.groundPreview,l=g?.landing,p=r?.arrivalStand?.arrivalPlan;
 if(!g||r.destinationId!==origin.id||r.actual?.IN!=null)return null;
 if(r.actual?.ON!=null&&g.taxiIn?.route?.directedEdges?.length&&g.motion){
  let path=v?.path;
  if(!path)try{path=liveGroundPreviewPath(t,g);}catch{return null;}
  if(!path||!Number.isFinite(g.motion.s))return null;
  return {id:t.id,modelId:t.modelId,path,edges:g.taxiIn.route.directedEdges,s:g.motion.s,actual:true,eta:r.actual.ON};
 }
 if(r.arrivalStand?.status!=="Reserved"||!p||p.airportId!==origin.id||p.modelId!==t.modelId||p.source!==data.source||p.sourceFetchedAt!==(data.fetchedAt??null)||!Array.isArray(p.taxiPoints)||!p.directedEdges?.length)return null;
 if(r.actual?.ON==null){
  if(!g.pose?.airborne||["Hold","Go-around"].includes(g.approach?.stage)||["Go-around","Missed approach pending"].includes(l?.stage))return null;
  const eta=standReleaseArrivalETA(r,now,origin);
  if(!Number.isFinite(eta)||eta>now+LEAD_MS)return null;
 }
 const runway=l?.plan?.ident??g.approach?.runway?.ident??g.arrivalIntent?.runway?.ident??p.runwayEnd;
 if(runway!==p.runwayEnd)return null;
 const path=forecastPath(data,p);if(!path)return null;
 return {id:t.id,modelId:t.modelId,path,edges:p.directedEdges,s:0,actual:false,airborne:r.actual?.ON==null,eta:r.actual?.ON??standReleaseArrivalETA(r,now,origin)};
}
export function opposingArrivalTaxiCorridors(state,origin,data,vehicles,now,departBefore=new Set()){
 if(data?.source!=="x-plane-apt.dat"||data.airportId!==origin.id||!data.graph?.nodes)return [];
 const byId=new Map(vehicles.map(v=>[v.id,v])),tails=new Map(state.tails.map(t=>[t.id,t]));
 const departing=vehicles.flatMap(v=>{
  const t=tails.get(v.id),r=t&&state.records[t.flightKey],g=r?.groundPreview;
  if(!v.path||v.path.reverse||v.towAttached||!["Taxi route ready","Taxi-out"].includes(g?.stage)||g.crossing||g.crossingContact?.controller==="Tower"||!g.taxi?.route?.directedEdges?.length)return [];
  return [{v,edges:g.taxi.route.directedEdges}];
 });
 if(!departing.length)return [];
 const allowed=graphEdges(data),result=[];
 const arrivals=state.tails.map(t=>inboundPlan(data,origin,t,state.records[t.flightKey],byId.get(t.id),now)).filter(Boolean).sort((a,b)=>(a.eta??Infinity)-(b.eta??Infinity)||a.id-b.id);
 for(const a of arrivals)for(const d of departing){
  if(a.id===d.v.id||a.airborne&&departBefore.has(a.id+":"+d.v.id))continue;
  for(const block of sharedBlocks(a.edges,d.edges,allowed)){
   const begin=data.graph.nodes[block.from],finish=data.graph.nodes[block.to];
   const aa=nodeSpan(a.path,begin,origin),ab=nodeSpan(a.path,finish,origin);
   const da=nodeSpan(d.v.path,finish,origin),db=nodeSpan(d.v.path,begin,origin);
   if(!aa||!ab||!da||!db||aa.lo>=ab.hi||da.lo>=db.hi||d.v.s>db.hi+EPS||da.lo>d.v.end+EPS)continue;
   // The arriving aircraft needs room for its entire footprint to pass
   // the divergence, not just for its nose to pass the junction centre.
   const pose=livePose(a.path,ab.hi),clearance=2*footprintRadius(liveShape(pose,a.modelId,origin))+10;
   const clearTo=Math.min(a.path.length,ab.hi+clearance);
   if(a.actual&&a.s>=clearTo-EPS)continue;
   const shapes=liveSweep(a.path,aa.lo,clearTo,origin,true);
   // Never install a new restriction over a currently committed braking
   // envelope. An already entered segment needs verified recovery, not
   // a retroactive clearance or a forced stop.
   if(liveShapesConflict(shapes,liveStoppingShapes(d.v,origin)))continue;
   result.push({id:"opposing-taxi:"+a.id+":"+d.v.id+":"+block.from+":"+block.to,stage:"Ground opposing taxi",shapes,admittedIds:vehicles.filter(v=>v.id!==d.v.id).map(v=>v.id),arrivalId:a.id,departureId:d.v.id,edges:block.edges,clearTo});
  }
 }
 return result;
}

// Prevent two ordinary outbound aircraft from committing to the same
// bidirectional single-lane segment in opposing directions. This is a
// Ground-only look-ahead restriction, never a runway authorization.
// Use the existing mapped segment and whole-footprint sweep, not a new
// route or a forced stop inside a committed braking envelope.
export function opposingDepartureTaxiCorridors(state,origin,data,vehicles){
 if(data?.source!=="x-plane-apt.dat"||data.airportId!==origin.id||!data.graph?.nodes)return [];
 const tails=new Map(state.tails.map(t=>[t.id,t])),allowed=graphEdges(data),result=[];
 const departures=vehicles.flatMap(v=>{
  const t=tails.get(v.id),g=t&&state.records[t.flightKey]?.groundPreview;
  if(!v.path||v.path.reverse||v.towAttached||v.junctionHoldEligible===false||!["Taxi route ready","Taxi-out"].includes(g?.stage)||g.crossing||g.crossingContact?.controller==="Tower"||!g.taxi?.route?.directedEdges?.length)return [];
  return [{v,edges:g.taxi.route.directedEdges}];
 }).sort((a,b)=>(a.v.priority??Infinity)-(b.v.priority??Infinity)||a.v.id-b.v.id);
 if(departures.length<2)return [];
 // Fixed priority for uncommitted pairs; a vehicle already entering the
 // shared lane wins only if the other can still stop clear. Do not claim
 // an escape from a cycle when both braking envelopes already occupy it.
 function candidate(a,b,block){
  const begin=data.graph.nodes[block.from],finish=data.graph.nodes[block.to];
  const aa=nodeSpan(a.v.path,begin,origin),ab=nodeSpan(a.v.path,finish,origin);
  const ba=nodeSpan(b.v.path,finish,origin),bb=nodeSpan(b.v.path,begin,origin);
  if(!aa||!ab||!ba||!bb||aa.lo>=ab.hi||ba.lo>=bb.hi||aa.lo>=a.v.end||ba.lo>=b.v.end)return null;
  const clearance=2*footprintRadius(liveShape(livePose(a.v.path,ab.hi),a.v.modelId,origin))+10;
  const otherClearance=2*footprintRadius(liveShape(livePose(b.v.path,bb.hi),b.v.modelId,origin))+10;
  const clearTo=ab.hi+clearance,otherClearTo=bb.hi+otherClearance;
  // Do not reserve a lane when either route terminates before its aircraft
  // can clear the junction; ordinary physical arbitration remains active.
  if(clearTo>a.v.end+EPS||otherClearTo>b.v.end+EPS||a.v.s>=clearTo-EPS||b.v.s>=otherClearTo-EPS)return null;
  const shapes=liveSweep(a.v.path,aa.lo,clearTo,origin,true);
  if(liveShapesConflict(shapes,liveStoppingShapes(b.v,origin)))return null;
  // Never create a priority promise that assumes another stopped aircraft
  // will move. At least the winner's currently remaining shared corridor
  // must be physically clear of all other actual stopping envelopes.
  if(vehicles.some(v=>v.id!==a.v.id&&v.id!==b.v.id&&liveShapesConflict(shapes,liveStoppingShapes(v,origin))))return null;
  return {id:"opposing-departure:"+a.v.id+":"+b.v.id+":"+block.from+":"+block.to,stage:"Ground opposing departures",shapes,admittedIds:vehicles.filter(v=>v.id!==b.v.id).map(v=>v.id),leaderId:a.v.id,followerId:b.v.id,edges:block.edges,clearTo};
 }
 for(let i=0;i<departures.length;i++)for(let j=i+1;j<departures.length;j++){
  const a=departures[i],b=departures[j];
  for(const block of sharedBlocks(a.edges,b.edges,allowed)){
   const first=candidate(a,b,block);
   const second=first?null:candidate(b,a,{from:block.to,to:block.from,edges:block.edges.slice().reverse().map(reversed)});
   if(first||second)result.push(first??second);
  }
 }
 return result;
}
