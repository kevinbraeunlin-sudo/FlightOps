import {measurePerformance,countPerformance} from "./performanceDiagnostics.js";
// POE-06 Landing II: verified local runway exit, no remote ground geometry or gate allocation.
// Game-only kinematics and conservative continuous swept protection.
import {bearing,distance,interpolate,offset} from "./runwayPlanning.js";
import {physicalRunway} from "./runwayIdentity.js";
import {runwayConnections} from "./taxiRouting.js";
import {surfaceEdgeAllowed} from "./airportSurfacePolicy.js";
import {buildSmoothGroundPlan,smoothGroundPosition,groundPrimitivePosition} from "./smoothGroundMotion.js";
import {landingBrakeProfile,progressiveExitBrakePlan,progressiveBrakeAt} from "./progressiveLandingBrake.js";
import {liveShape,liveSweep,createStableSweepScan,liveShapesConflict,liveStoppingShapes,liveRunwayIntrusion} from "./liveAircraftGround.js";
import {straightSweep,footprintCorners} from "./aircraftFootprints.js";
import {finalCoordinates} from "./progressiveApproach.js";
import {taxiDynamics} from "./taxiDynamics.js";
const KT=.514444,metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((b-a+540)%360-180);
const coord=n=>({lat:n.lat,lng:n.lon});
// Munich's curved rapid exits can have >7 surveyed nodes before the
// complete widebody footprint is clear. Bound by physical distance AND
// expansions, not the former short node count alone.
const LEAD_M=220,MAX_NODES=32,MAX_CANDIDATES=64,MAX_EXPANSIONS=384,MAX_EXIT_DISTANCE_M=1000;
// Exit graph geometry and the catalogue runway are separate data sources.
// Orient the mapped axis to the assigned landing direction; do not snap
// or move the actual aircraft pose or replace the landing threshold.
function mappedExitAxis(rw,plan,pose){
 const geometry=rw.geometry;
 if(!Array.isArray(geometry)||geometry.length<2)return null;
 let threshold=coord(geometry[0]),opposite=coord(geometry.at(-1)),heading=bearing(threshold,opposite);
 if(turn(heading,plan.heading)>90){[threshold,opposite]=[opposite,threshold];heading=bearing(threshold,opposite);}
 const axis={threshold,opposite,heading},lengthM=metres(threshold,opposite);
 const q=finalCoordinates(axis,pose);
 if(!Number.isFinite(lengthM)||lengthM<100||turn(heading,plan.heading)>2||Math.abs(q.crossNm)*1852>15)return null;
 return axis;
}
function pathOf(smooth,modelId){
 let length=0;const parts=[...new Set(smooth.segments.map(s=>s.p))].map(p=>{const row={p,start:length,end:length+p.length};length=row.end;return row;});
 return {parts,length,modelId,reverse:false};
}
function adjacency(data,modelId){
 const m=new Map(),add=(a,b,e)=>{if(!m.has(a))m.set(a,[]);m.get(a).push({to:b,wayId:e.wayId,ref:e.ref??null});};
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind)||!data.graph.nodes[e.from]||!data.graph.nodes[e.to])continue;
  const dir=String(e.oneway||"").toLowerCase();if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;
  if(dir!=="-1"&&surfaceEdgeAllowed(data,e,modelId))add(e.from,e.to,e);if(!["yes","1","true"].includes(dir)&&surfaceEdgeAllowed(data,{...e,from:e.to,to:e.from},modelId))add(e.to,e.from,e);
 }
 for(const v of m.values())v.sort((a,b)=>a.to-b.to);return m;
}
export function progressiveExitCandidates(...args){
 countPerformance("poe-arrival-exit-searches");
 return measurePerformance("poe-detail-arrival-exit-plan",()=>progressiveExitCandidatesImpl(...args));
}
function progressiveExitCandidatesImpl(data,origin,barriers,landing,pose,vehicles=[],owners=[],id=null,brakeMode="Normal",initialDecel=0,delay=null,includeHandoffs=false){
 const stopped=pose.groundSpeedKt<=1e-6&&landing.stage==="Awaiting runway exit";
 if(!data?.graph?.nodes||!Array.isArray(data.graph.edges)||landing.plan.airportId!==origin.id||pose.airborne||!stopped&&pose.groundSpeedKt<=30)return [];
 const plan=landing.plan,own=barriers.filter(b=>b.key===plan.key),foreign=barriers.filter(b=>b.key!==plan.key);
 if(!own.length)return [];
 const adj=adjacency(data,landing.modelId),nodes=data.graph.nodes,runwayNodes=new Set(data.features.filter(f=>f.kind==="runway"&&!f.area).flatMap(f=>f.nodeIds||[])),occupied=vehicles.filter(v=>v.id!==id).flatMap(v=>liveStoppingShapes(v,origin));
 // Airborne arrivals are sequencing intents, not obstacles to a landing
 // already on the pavement. A lined-up departure cannot begin its roll
 // until this aircraft clears; only its actual line-up/standing sweep
 // is relevant here. Retain all other physical corridor reservations.
 const other=owners.filter(o=>o.id!==id&&!(o.key===plan.key&&["Landing final","Go-around"].includes(o.stage))).flatMap(o=>["Line-up","Line-up ready"].includes(o.stage)?o.shapes||[]:o.fullShapes||o.shapes||[]);
 const startM=-finalCoordinates(plan,pose).alongNm*1852,candidates=[];
 for(const rw of data.features.filter(f=>f.kind==="runway"&&!f.area&&String(f.ref||"").split(/[\s/;,]+/).some(x=>physicalRunway(x)===plan.key))){
  const axis=mappedExitAxis(rw,plan,pose);if(!axis)continue;
  for(const node of runwayConnections(data,rw.id)){
   const n=nodes[node];if(!n)continue;const entry=coord(n),c=finalCoordinates(plan,entry),entryM=-c.alongNm*1852;
   // A stationary aircraft can taxi to the next forward connection
   // directly from its actual position; no 220 m high-speed lead needed.
   if(entryM<=startM+(stopped?5:LEAD_M)||entryM>=plan.lengthM||Math.abs(finalCoordinates(axis,entry).crossNm)*1852>3||turn(pose.heading,bearing(pose,entry))>2)continue;
   const d=metres(pose,entry),start=stopped?{lat:pose.lat,lng:pose.lng}:interpolate(pose,entry,1-LEAD_M/d),heading=bearing(pose,entry);
   if(!stopped&&metres(pose,start)<1||turn(heading,pose.heading)>2)continue;
   // Bound search per connection, so a complex earlier junction cannot
   // exhaust the budget for every later exit on the runway.
   const queue=[[node]];let attempts=0,expanded=0;
   // For a stopped native arrival, preserve a clear short exit but also
   // inspect directed branches beyond it for a usable forward taxi handoff.
   // Do not change rolling trajectories or the existing search bounds.
   const stoppedNativeHandoffs=stopped&&data.source==="x-plane-apt.dat"&&includeHandoffs;
   const acceptedPrefixes=new Set();
   while(queue.length&&attempts<MAX_CANDIDATES&&expanded++<MAX_EXPANSIONS){
    const chain=queue.shift(),last=chain.at(-1),q=coord(nodes[last]);
    // Do not spend a geometry/braking candidate on a centreline point
    // whose full model-specific footprint is still on the runway.
    const lastHeading=chain.length>1?bearing(coord(nodes[chain.at(-2)]),q):heading;
    if(chain.length>1&&metres(entry,q)>60&&!liveRunwayIntrusion({...q,heading:lastHeading},landing.modelId,origin,barriers).length){
     attempts++;
     const buildCandidate=chain=>{try{
      const last=chain.at(-1),points=[start,...chain.map(i=>coord(nodes[i]))];
      const exitAngle=turn(heading,bearing(entry,points[2])),highSpeed=exitAngle<=45;
      const exitRef=adj.get(node)?.find(e=>e.to===chain[1])?.ref??null;
      if(exitAngle>105)return null;
      // Forward taxi mode starts from zero speed without tug pushback.
      const smooth=stopped?buildSmoothGroundPlan(points,20,landing.modelId,false,"forward",3,1):buildSmoothGroundPlan(points,highSpeed?30:25,landing.modelId,true,null,3,1,null,false,highSpeed,true),path=pathOf(smooth,landing.modelId);
      const brakeTarget=path.parts[0].p.a;
      const end=smoothGroundPosition(smooth,smooth.durationMs+1);
      const profile=plan.braking??landingBrakeProfile(landing.modelId),brake=stopped?{version:0,seconds:0,mode:"Taxi from stop"}:progressiveExitBrakePlan(metres(pose,brakeTarget),pose.groundSpeedKt,smooth.entrySpeedKt,profile,brakeMode,initialDecel,delay??profile.delay);
      if(!brake||!stopped&&smooth.entrySpeedKt<15||liveRunwayIntrusion(end,landing.modelId,origin,barriers).length)return null;
      const rollout=stopped?[]:[straightSweep(liveShape({...pose,heading},landing.modelId,origin),metres(pose,brakeTarget))];
      const exitShapes=liveSweep(path,0,path.length,origin,true),shapes=[...rollout,...exitShapes];
      if(liveShapesConflict(shapes,occupied)||liveShapesConflict(shapes,other))return null;
      // Tower may coordinate an intersection crossed on the landing roll
      // or a mapped, size-compatible taxiway exit. Reserve each affected
      // physical runway, not merely the intersection rectangle, until
      // the full aircraft and remaining exit sweep are clear of all.
      // No longitudinal foreign runway graph edges or unknown identities.
      const touched=foreign.filter(b=>liveShapesConflict(shapes,[b.shape]));
      if(touched.some(b=>!b.key))return null;
      const crossingKeys=[...new Set(touched.map(b=>b.key))].sort();
      const crossingProtection=crossingKeys.map(key=>({key,shapes:foreign.filter(b=>b.key===key).map(b=>b.shape)}));
      const crossingShapes=crossingProtection.flatMap(x=>x.shapes);
      if(crossingKeys.length&&(owners.some(o=>o.id!==id&&crossingKeys.includes(o.key))||liveShapesConflict(crossingShapes,occupied)||liveShapesConflict(crossingShapes,other)))return null;
      // Entire straight lead stays on the verified own runway; curve may depart only once.
      if(!liveShapesConflict([liveShape({...brakeTarget,heading},landing.modelId,origin)],own.map(b=>b.shape)))return null;
      let clear=false,returns=false;
      for(let s=0;s<=path.length;s+=2){const on=liveShapesConflict(liveSweep(path,s,Math.min(path.length,s+2),origin),own.map(b=>b.shape));if(!on)clear=true;else if(clear)returns=true;}
      if(returns)return null;
      return {node,runwayId:rw.id,releaseNodeId:last,chain:[...chain],entry,points,heading,start:brakeTarget,initialPose:{...pose},brake,smooth,path,rolloutM:metres(pose,brakeTarget),durationMs:Math.ceil(brake.seconds*1000+smooth.durationMs),entrySpeedKt:stopped?0:smooth.entrySpeedKt,exitAngle,exitRef,entryAlongM:entryM,highSpeed:!stopped&&highSpeed,shapes,crossingKeys,crossingShapes,crossingProtection,modelId:landing.modelId};
     }catch{return null;}};
     let candidate=buildCandidate(chain);
     if(candidate){
      if(stoppedNativeHandoffs){
       if(chain.some((_,i)=>i>=1&&i<chain.length-1&&acceptedPrefixes.has(chain.slice(0,i+1).join(","))))candidate={...candidate,onwardAlternative:true};
       acceptedPrefixes.add(chain.join(","));
      }
      // A dense exit often clears the footprint at an intermediate map
      // node. Keep a safe stopping buffer along the same forward exit.
      // X-Plane names one physical taxiway across multiple source edges;
      // follow only an unambiguous forward continuation, including on
      // ordinary exits. Each directed edge and the entire longer path
      // must still pass the original size, movement and protection checks.
      // If the extension is not verified, keep the original safe exit.
      let selected=candidate;const handoffs=[];
      if(candidate.highSpeed||!stopped&&data.source==="x-plane-apt.dat"){
       const extended=[...chain];let extra=0;
       while(extended.length<MAX_NODES&&extra<240){
        const prev=extended.at(-2),last=extended.at(-1),prior=adj.get(prev)?.find(e=>e.to===last);
        if(!prior)break;
        const here=coord(nodes[last]),incoming=bearing(coord(nodes[prev]),here);
        const links=(adj.get(last)||[]).filter(e=>(e.wayId===prior.wayId||data.source==="x-plane-apt.dat"&&prior.ref&&e.ref===prior.ref)&&!extended.includes(e.to)&&!runwayNodes.has(e.to)&&metres(entry,coord(nodes[e.to]))<=MAX_EXIT_DISTANCE_M&&turn(incoming,bearing(here,coord(nodes[e.to])))<=45);
        if(links.length!==1)break;
        // Preserve a footprint-clear junction before extending along the
        // named exit past an intersecting compatible taxiway.
        if(includeHandoffs&&extended.length>chain.length&&(adj.get(last)||[]).some(e=>e.to!==prev&&e.to!==links[0].to&&!extended.includes(e.to)&&!runwayNodes.has(e.to)&&turn(incoming,bearing(here,coord(nodes[e.to])))<=105)){
         const handoff=buildCandidate(extended);if(handoff)handoffs.push(handoff);
        }
        const next=links[0].to;extra+=metres(here,coord(nodes[next]));extended.push(next);
       }
       if(extra>=50){const longer=buildCandidate(extended);if(longer)selected=longer;}
      }
      candidates.push(selected);
      // Keep original stopping buffer as fallback. Earlier alternatives
      // must independently satisfy the same exit braking and sweep checks.
      if(includeHandoffs)for(const e of [candidate,...handoffs])if(e.releaseNodeId!==selected.releaseNodeId&&!candidates.some(x=>x.chain.join(",")===e.chain.join(",")))candidates.push({...e,onwardAlternative:true});
      // Clearing the runway is not necessarily a usable taxi handoff.
      // At a dense native exit the first clear endpoint can be immediately
      // before a bend. Continue the SAME mapped exit through that bend,
      // and try each later independently verified tangent. No sharp turn
      // from rest, invented link or permission to enter another runway.
      // Preserve the established default candidate and bound this branch.
      if(includeHandoffs&&data.source==="x-plane-apt.dat"&&!stopped){
       const extended=[...chain];let extra=0;
       for(let j=0;j<12&&extended.length<MAX_NODES&&extra<240;j++){
        const prev=extended.at(-2),last=extended.at(-1),prior=adj.get(prev)?.find(e=>e.to===last);
        if(!prior?.ref)break;
        const here=coord(nodes[last]),incoming=bearing(coord(nodes[prev]),here);
        const links=(adj.get(last)||[]).filter(e=>e.ref===prior.ref&&!extended.includes(e.to)&&!runwayNodes.has(e.to)&&metres(entry,coord(nodes[e.to]))<=MAX_EXIT_DISTANCE_M&&turn(incoming,bearing(here,coord(nodes[e.to])))<=105);
        if(links.length!==1)break;
        const next=links[0].to;extra+=metres(here,coord(nodes[next]));extended.push(next);
        if(extra>240)break;
        const key=extended.join(",");
        if(candidates.some(x=>x.chain.join(",")===key))continue;
        const later=buildCandidate(extended);
        if(later)candidates.push({...later,onwardAlternative:true});
       }
      }
      if(!stoppedNativeHandoffs)continue;
     }
    }
    // Prefer continuing the same mapped taxiway through its dense
    // curved nodes before exploring branches at later intersections.
    const priorWay=chain.length>1?adj.get(chain.at(-2))?.find(e=>e.to===last)?.wayId:null;
    const links=[...(adj.get(last)||[])].sort((a,b)=>Number(b.wayId===priorWay)-Number(a.wayId===priorWay)||a.to-b.to);
    if(chain.length<MAX_NODES)for(const e of links){
     if(chain.includes(e.to)||runwayNodes.has(e.to))continue;
     const b=coord(nodes[e.to]);if(metres(entry,b)>MAX_EXIT_DISTANCE_M)continue;
     if(chain.length===1&&turn(heading,bearing(entry,b))>105)continue;
     queue.push([...chain,e.to]);if(queue.length>100)break;
    }
   }
  }
 }
 // Use the same sampled footprint and remaining swept path as actual
 // runway release, not the time when the aircraft's centre crosses a line.
 countPerformance("poe-arrival-exit-candidates",candidates.length);
 measurePerformance("poe-detail-arrival-exit-clearance-scan",()=>{
  for(const e of candidates){
   e.clearMs=e.durationMs;
   const protectedShapes=barriers.filter(b=>b.key===plan.key||e.crossingKeys?.includes(b.key)).map(b=>b.shape);
   const sweepScan=createStableSweepScan(e.path,origin);
   for(let ms=Math.ceil(e.brake.seconds)*1000;ms<e.durationMs;ms+=1000){
    const q=exitPose(e,ms,plan.fieldFt);
    if(!liveRunwayIntrusion(q,e.modelId,origin,barriers).length){
     countPerformance("poe-arrival-exit-clearance-sweeps");
     if(!liveShapesConflict(exitRemainingShapes(e,q,ms,origin,sweepScan),protectedShapes)){e.clearMs=ms;break;}
    }
   }
  }
 });
 return candidates.sort((a,b)=>a.clearMs-b.clearMs||a.durationMs-b.durationMs||a.node-b.node);
}
export function planProgressiveExit(data,origin,barriers,landing,pose,vehicles=[],owners=[],id=null){
 return progressiveExitCandidates(data,origin,barriers,landing,pose,vehicles,owners,id)[0]??null;
}
export function exitPose(e,elapsed,fieldFt){
 const t=Math.max(0,elapsed/1000),b=e.brake;
 if(t<b.seconds){
  // Backward compatible with already persisted legacy exit trajectories.
  let m,speed;
  if(b.version===1){const q=progressiveBrakeAt(b,t);m=q.distanceM;speed=q.speedKt;}
  else{const v=e.initialPose.groundSpeedKt*KT,braking=Math.min(t,b.brakeSeconds);m=v*braking-b.deceleration*braking*braking/2+Math.max(0,t-b.brakeSeconds)*e.entrySpeedKt*KT;speed=(v-b.deceleration*braking)/KT;}
  return {...offset(e.initialPose,e.heading,Math.min(e.rolloutM,m)/1852),heading:e.heading,groundSpeedKt:speed,iasKt:0,altitudeFt:fieldFt,aglFt:0,airborne:false};
 }
 const last=e.smooth.segments.at(-1),finished=elapsed>=e.durationMs;
 const q=finished?{...groundPrimitivePosition(last.p,last.to),groundSpeedKt:0}:smoothGroundPosition(e.smooth,Math.min(e.smooth.durationMs,elapsed-b.seconds*1000));
 return {...q,iasKt:0,altitudeFt:fieldFt,aglFt:0,airborne:false};
}
// Exact timeline-to-distance handoff; no nearest-point snapping.
export function exitPathProgress(e,elapsed){
 if(elapsed<e.brake.seconds*1000)return 0;
 if(elapsed>=e.durationMs)return e.path.length;
 // The immutable smooth timeline identifies the exact part/arc distance.
 const t=Math.min(e.smooth.durationMs,Math.max(0,elapsed-e.brake.seconds*1000))/1000;
 const seg=e.smooth.segments.find(s=>t<s.end)||e.smooth.segments.at(-1),u=Math.max(0,Math.min(1,(t-seg.start)/seg.seconds)),mean=(seg.v0+seg.v1)/2;
 const frac=mean>0?(seg.v0*u+(seg.v1-seg.v0)*u*u/2)/mean:u;
 // JSON replay duplicates primitive object identities, use stable sourcePartIndex.
 const row=e.path.parts.find(x=>x.p.sourcePartIndex===seg.p.sourcePartIndex);
 return row?row.start+seg.from+(seg.to-seg.from)*frac:0;
}
export function exitRemainingShapes(e,pose,elapsed,origin,sweepScan=null){
 const shapes=(from,to)=>sweepScan?sweepScan(from,to):liveSweep(e.path,from,to,origin,true);
 if(elapsed<e.brake.seconds*1000)return [straightSweep(liveShape(pose,e.modelId,origin),metres(pose,e.start)),...shapes(0,e.path.length)];
 // Use the very same fixed curve bins as the shared Ground solver.
 // A shrinking reservation must not acquire differently oriented boxes.
 return shapes(exitPathProgress(e,elapsed),e.path.length);
}
// Reuse precisely the verified exit geometry, not a separately rounded
// taxi route. Ground's ordinary stopping-envelope solver owns this path.
export function exitGroundPath(e){
 const kin=taxiDynamics(e.modelId,1);
 return {...e.path,kin:{...kin,straightKt:e.highSpeed?Math.max(30,e.entrySpeedKt??0):kin.straightKt}};

}
export function lineUpBehindExit(plan,owner){
 if(!owner.exitVerified||owner.ident!==plan.ident||!Number.isFinite(owner.vacateAt)||!owner.currentShape||!owner.shapes?.length||!plan.lineShapes?.length||!plan.readyShapes?.length)return false;
 const h=owner.heading*Math.PI/180;if(!Number.isFinite(h))return false;
 const axis={x:Math.sin(h),y:Math.cos(h)},projection=p=>p.x*axis.x+p.y*axis.y;
 const rear=Math.min(...footprintCorners(owner.currentShape).map(projection));
 const entry=Math.max(...[...plan.lineShapes,...plan.readyShapes].flatMap(footprintCorners).map(projection));
 return rear>entry+10&&!liveShapesConflict([...plan.lineShapes,...plan.readyShapes],owner.shapes);
}


// Release each crossing runway as soon as the ACTUAL footprint and entire
// remaining verified exit path are clear. A predicted clear time alone never
// grants another movement. Store release in the checkpointed exit record.
export function releaseExitCrossings(e,pose,elapsed,origin,at){
 if(!e?.crossingProtection?.length)return;
 const footprint=liveShape(pose,e.modelId,origin),remaining=exitRemainingShapes(e,pose,elapsed,origin);
 for(const protection of e.crossingProtection){
  if(e.crossingReleasedAt?.[protection.key]!=null)continue;
  if(!liveShapesConflict([footprint,...remaining],protection.shapes)){
   e.crossingReleasedAt??={};e.crossingReleasedAt[protection.key]=at;
  }
 }
}
