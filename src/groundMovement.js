import {countPerformance} from "./performanceDiagnostics.js";
import {mexicoAlternateStands} from "./mmmxStands.js";
import {stuttgart07Policy,stuttgart07DepartureRunway,stuttgart07PathAllowed} from "./eddsRunwayEntry.js";
import {eddfPushbackV} from "./eddfFinalStands.js";
import {appendHold,normalizeHold} from "./groundHolds.js";
import {dynamicTaxiAlternative} from "./dynamicTaxiRouting.js";
import {validateTaxiDynamicsVersion} from "./taxiDynamics.js";
import {taxiControlTiming,controlledTaxiTime} from "./taxiOutTiming.js";
import {standRoutingSource,munichD3Access} from "./standLeadIn.js";
import {taxiRouteInfo,validateTaxiRouteInfo,trafficAlternative,selectDepartureVariant} from "./groundTraffic.js";
// Version 1 simulation-only outbound path. No guessed links or real-world clearance.
import {mappedPushback,buildStandDeparturePlan,standDeparturePosition,compactPushbackEligible} from "./standDeparture.js";
import {standDeparturePreference} from "./airportPreferences.js";
import {groundSpeedProfile} from "./groundSpeedProfiles.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {bearing,distance,interpolate,offset,windComponents} from "./runwayPlanning.js";
import {computeTaxiRoute,runwayConnections,taxiPreferenceOptions,DEFAULT_TAXI_SPEED} from "./taxiRouting.js";
import {operatingTaxiOptions,mergeOperatingTaxiOptions} from "./airportOperatingProfiles.js";
import {airportPreference} from "./airportPreferences.js";
import {createGroundPlanCache} from "./groundPlanCache.js";
import {surfaceRunwayAllowed} from "./airportSurfacePolicy.js";
const KT=.514444,ACC=.45,DEC=.65,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const point=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs(((b-a+540)%360)-180);
const norm=h=>((h%360)+360)%360;
const angleLerp=(a,b,t)=>norm(a+(((b-a+540)%360)-180)*t);
const cornerSpeed=(a,b)=>{const t=turn(a,b);return t<15?25:t<45?15:t<90?10:5;};
export const GROUND_VERSION=4;
export function buildGroundPlan(points,speedKt,version=1,modelId=null,departure=null,dynamicsVersion=0,hold=null){
 if(version===4)return buildStandDeparturePlan(points,speedKt,modelId,departure,dynamicsVersion,hold);
 if(hold)throw Error("Runway hold requires mapped stand departure");
 if(version===2)return buildSmoothGroundPlan(points,speedKt);
 if(version===3){if(!groundSpeedProfile(modelId))throw Error("Missing ground speed profile");return buildSmoothGroundPlan(points,speedKt,modelId,false,null,1,dynamicsVersion);}
 if(version!==1)throw Error("Unsupported ground profile version");
 if(!Array.isArray(points)||points.length<2||points.length>2000||points.some(p=>!point(p))||!Number.isFinite(speedKt)||speedKt<20||speedKt>25)throw Error("Invalid ground path");
 const raw=points.slice(1).map((b,i)=>({a:points[i],b,m:metres(points[i],b),heading:bearing(points[i],b)}));
 if(raw.some(l=>l.m<.05||l.m>10000)||raw.reduce((n,l)=>n+l.m,0)>50000||raw[0].m<1)throw Error("Invalid ground geometry");
 // Pushback is a game approximation along the first mapped edge; no inferred apron connection.
 const first=raw[0],pushM=Math.min(30,first.m/2),split=interpolate(first.a,first.b,pushM/first.m);
 const legs=[{a:first.a,b:split,m:pushM,heading:first.heading,push:true},{...first,a:split,m:first.m-pushM},...raw.slice(1)];
 const caps=legs.map(l=>(l.push?4:speedKt)*KT),v=Array(legs.length+1).fill(0);
 for(let i=1;i<legs.length;i++)v[i]=legs[i-1].push?0:Math.min(caps[i-1],caps[i],cornerSpeed(legs[i-1].heading,legs[i].heading)*KT);
 for(let i=0;i<legs.length;i++)v[i+1]=Math.min(v[i+1],Math.sqrt(v[i]**2+2*ACC*legs[i].m));
 for(let i=legs.length-1;i>=0;i--)v[i]=Math.min(v[i],Math.sqrt(v[i+1]**2+2*DEC*legs[i].m));
 let elapsed=0;const segments=[];
 const add=(l,from,to,v0,v1,dt,phase,heading0,heading1=heading0)=>{if(dt<=1e-8)return;segments.push({a:interpolate(l.a,l.b,from/l.m),b:interpolate(l.a,l.b,to/l.m),v0,v1,start:elapsed,end:elapsed+dt,seconds:dt,phase,heading0,heading1});elapsed+=dt;};
 for(let i=0;i<legs.length;i++){
  const l=legs[i],start=v[i],end=v[i+1],peak=Math.min(caps[i],Math.sqrt((2*l.m*ACC*DEC+DEC*start**2+ACC*end**2)/(ACC+DEC)));
  const up=Math.max(0,(peak**2-start**2)/(2*ACC)),down=Math.max(0,(peak**2-end**2)/(2*DEC)),cruise=Math.max(0,l.m-up-down);
  const phase=l.push?"Pushback":"Taxi-out",heading=l.push?norm(l.heading+180):l.heading;
  add(l,0,up,start,peak,(peak-start)/ACC,phase,heading);
  add(l,up,up+cruise,peak,peak,cruise/Math.max(peak,.001),phase,heading);
  add(l,up+cruise,l.m,peak,end,(peak-end)/DEC,phase,heading);
  if(l.push){segments.push({a:l.b,b:l.b,v0:0,v1:0,start:elapsed,end:elapsed+6,seconds:6,phase:"Pushback",heading0:heading,heading1:l.heading});elapsed+=6;}
 }
 const durationMs=Math.round(elapsed*1000);if(durationMs<1000||durationMs>45*60000)throw Error("Ground time outside supported range");
 return {segments,durationMs,distanceM:raw.reduce((n,l)=>n+l.m,0)};
}
const departureCache=createGroundPlanCache();
export function planGroundDeparture(data,profile,airportId,modelId,stand,runway,requestOverride=null,routeId=null,traffic=null,start=null,dynamicsVersion=0,dynamicRouting=false,failedMemo=null){
 if(!data||!stand||!runway)return null;
 // A previously parked aircraft can still hold the old spur-tip snapshot.
 // Resolve only the access path; do not move or rotate its parking pose.
 stand=munichD3Access(data,stand);
 const preference=airportPreference(profile,airportId);
 const compute=()=>departureCache.get(data,[airportId,modelId,stand,runway,requestOverride,routeId,dynamicsVersion,preference],()=>solveGroundDeparture(data,profile,airportId,modelId,stand,runway,requestOverride,routeId,[],dynamicsVersion));
 const base=failedMemo?failedMemo(data,"base",[airportId,modelId,stand,requestOverride,routeId,dynamicsVersion,preference],runway,compute):compute();
 if(requestOverride)return base;
 let chosen=selectDepartureVariant(base,traffic,start,[airportId,modelId,stand.id,routeId,start].join(":"));
 if(dynamicRouting){const before=chosen;chosen=dynamicTaxiAlternative(chosen,traffic,start,blocked=>solveGroundDeparture(data,profile,airportId,modelId,stand,runway,null,routeId,blocked,dynamicsVersion),x=>x?.ground);if(!chosen||chosen!==before)return chosen;}
 // Do not abandon valid preferred profiles to avoid shared trunk traffic.
 if(chosen?.ground?.taxiRoute?.status==="preferred"&&chosen.fixedRank>0)return chosen;
 return trafficAlternative(chosen,traffic,start,blocked=>solveGroundDeparture(data,profile,airportId,modelId,stand,runway,null,routeId,blocked,dynamicsVersion),x=>x?.ground);
}
// POE: use the same preference/entry solver, but begin at the verified release
// anchor rather than the parking stand. No old traffic reservations or pushback.
export function planGroundDepartureFromRelease(data,profile,airportId,modelId,stand,runway,routeId,release,trafficBlocks=[]){
 if(!release?.prefix?.length||!data?.graph?.nodes?.[release.nodeId])return null;
 return solveGroundDeparture(data,profile,airportId,modelId,stand,runway,null,routeId,trafficBlocks,1,release);
}
// Reuse the same bounded directed solver, but reject unusable physical
// handoffs before they can hide later branches at the same runway entry.
// Deliberately uncached: the caller's acceptance function is not a cache key.
export function planGroundDepartureVerified(data,profile,airportId,modelId,stand,runway,routeId,accept){
 if(!data||!stand||!runway||typeof accept!=="function")return null;
 return solveGroundDeparture(data,profile,airportId,modelId,munichD3Access(data,stand),runway,null,routeId,[],1,null,accept);
}
function solveGroundDeparture(data,profile,airportId,modelId,stand,runway,requestOverride,routeId,trafficBlocks=[],dynamicsVersion=0,release=null,accept=null){
 const attempt=s=>solveGroundDepartureSingle(data,profile,airportId,modelId,s,runway,requestOverride,routeId,trafficBlocks,dynamicsVersion,release,accept);
 let best=attempt(stand);if(release)return best;
 // Rank every verified mapped branch by the same preference/corridor score.
 for(const alternate of mexicoAlternateStands(data,stand)){const result=attempt(alternate);if(result&&(!best||result.fixedRank>best.fixedRank||result.fixedRank===best.fixedRank&&(result.corridorRank>best.corridorRank||result.corridorRank===best.corridorRank&&result.score<best.score)))best=result;}
 return best;
}
function solveGroundDepartureSingle(data,profile,airportId,modelId,stand,runway,requestOverride,routeId,trafficBlocks=[],dynamicsVersion=0,release=null,accept=null){
 if(!data||!stand||!runway||!surfaceRunwayAllowed(data,runway.ident,modelId))return null;
 // New EDDF V departures require a resolved forward exit. Do not silently
 // push back an old parked V snapshot; the owner may reposition it explicitly.
 if(data.standConnectionRevision>=2&&/^V\s*\d+[A-Z]?$/i.test(stand.label||"")){
  if(eddfPushbackV(stand.label)){if(!stand.requiresPushback||stand.driveThrough)return null;}
  else if(!stand.driveThrough)return null;
 }
 const policy=stuttgart07Policy(data,airportId,runway.ident,stand);
 if(policy){runway=stuttgart07DepartureRunway(runway,policy);if(!runway)return null;}
 const pref=airportPreference(profile,airportId).taxiRoutes||[],length=distance(runway.threshold,runway.opposite),candidates=[];
 for(const rw of data.features||[]){
  if(requestOverride?.runwayId&&rw.id!==requestOverride.runwayId||rw.kind!=="runway"||rw.area||!String(rw.ref||"").toUpperCase().split(/[\s/;,]+/).includes(runway.ident))continue;
  for(const node of runwayConnections(data,rw.id)){
   if(policy&&node!==policy.node||requestOverride?.runwayNodeId!=null&&node!==requestOverride.runwayNodeId)continue;
   const n=data.graph.nodes[node];if(!n)continue;const entry={lat:n.lat,lng:n.lon};
   const ahead=distance(runway.threshold,entry),remaining=distance(entry,runway.opposite);
   // Near the departure threshold and aligned with the selected runway. No shortcut across pavement.
   if(ahead>Math.min(.25,length*.15)||remaining<length*.85||remaining>length+.015||ahead+remaining-length>.025)continue;
   candidates.push({rw,node,entry,ahead,remaining});
  }
 }
 countPerformance("trace-runway-entry-candidates",candidates.length);candidates.sort((a,b)=>a.ahead-b.ahead||a.node-b.node);
 let best=null;const alternatives=new Map();
 const runwayEdges=new Set((data.graph.edges||[]).filter(e=>e.kind==="runway").flatMap(e=>[e.from+":"+e.to,e.to+":"+e.from]));
 for(const edge of [...trafficBlocks,...(policy?.blocked||[])])runwayEdges.add(edge);
 const degree=new Map();
 if(stand.parkingVersion===2)for(const e of data.graph.edges||[])if(["taxiway","taxilane"].includes(e.kind)){if(!degree.has(e.from))degree.set(e.from,new Set());if(!degree.has(e.to))degree.set(e.to,new Set());degree.get(e.from).add(e.to);degree.get(e.to).add(e.from);}
 const startNode=stand.nodeId;
 const source=release?{...data,graph:{...data.graph,positions:data.graph.positions.map(p=>p.featureId===stand.id?{...p,connectedNodeIds:[release.nodeId]}:p)}}:standRoutingSource(data,stand);
 if(release){
  const n=data.graph.nodes[release.nodeId],anchor={lat:n.lat,lng:n.lon};
  if(metres(release.prefix.at(-1),anchor)>.1)return null;
  const h=release.prefix.length>1?bearing(release.prefix.at(-2),anchor):release.heading;
  for(const e of data.graph.edges){
   const other=e.from===release.nodeId?e.to:e.to===release.nodeId?e.from:null;
   if(other==null||!data.graph.nodes[other])continue;
   const q=data.graph.nodes[other];
   if(turn(h,bearing(anchor,{lat:q.lat,lng:q.lon}))>105)runwayEdges.add(release.nodeId+":"+other);
  }
 }
 for(const c of candidates.slice(0,12)){
  // Filter impossible final approach directions before graph search.
  const entryBlocked=new Set(runwayEdges),runwayHeading=bearing(c.entry,runway.opposite);
  for(const e of data.graph.edges){const from=e.to===c.node?e.from:e.from===c.node?e.to:null,q=data.graph.nodes[from];if(q&&turn(bearing({lat:q.lat,lng:q.lon},c.entry),runwayHeading)>105)entryBlocked.add(from+":"+c.node);}
  const request={direction:"departure",modelId,runwayId:c.rw.id,runwayEnd:runway.ident,standId:stand.id,runwayNodeId:c.node,routeId};
  const options=requestOverride?[{mode:"full",wayIds:requestOverride.wayIds||[],speedKt:requestOverride.speedKt??DEFAULT_TAXI_SPEED,rank:1000}]:mergeOperatingTaxiOptions(taxiPreferenceOptions(pref,request),operatingTaxiOptions(profile,airportId,"departure",runway,stand.id,modelId));
  let solvedRank=null;
  for(const option of options){if(solvedRank!==null&&option.rank<solvedRank)break;const speedKt=option.speedKt;let solved=false;
  try{
   const blockedNodeIds=c.rw.nodeIds.filter(n=>n!==c.node);
   const routeRequest={...request,routeMode:option.mode,wayIds:option.wayIds,operatingNetwork:option.operatingNetwork,programmedSegment:option.programmedSegment,speedKt,blockedNodeIds,blockedEdges:entryBlocked};
   countPerformance("trace-initial-route-attempt");const first=computeTaxiRoute(source,routeRequest);countPerformance("trace-initial-route-found");
   const attempts=[{path:first,blocked:null}];
   // A valid graph path can still lack a physically aligned pushback.
   // Try a bounded number of alternate branches near the stand, preserving
   // mandatory taxiways, direction restrictions and the selected runway entry.
   if(stand.parkingVersion===2){let covered=0;
    for(const e of first.edges.slice(0,64)){if(covered>650||attempts.length>=9)break;covered+=e.lengthM;
     const d=degree.get(e.from)?.size||0;
     // A normal stand can join a two-way taxiway at a degree-two node.
     if(d>=3||e.from===stand.nodeId&&d>=2)attempts.push({path:null,blocked:e.from+":"+e.to});
    }
   }
   for(const attempt of attempts){try{
   countPerformance("trace-branch-attempt");const path=attempt.path||computeTaxiRoute(source,{...routeRequest,blockedEdges:new Set([...entryBlocked,attempt.blocked])});countPerformance("trace-branch-path-found");
   if(!stuttgart07PathAllowed(policy,path))continue;
   const points=path.nodes.map(id=>({lat:data.graph.nodes[id].lat,lng:data.graph.nodes[id].lon}));
   let version=3,departure=null;
   if(release){
    if(path.nodes[0]!==release.nodeId)continue;
    points.unshift(...release.prefix.slice(0,-1));
    if(turn(release.heading,bearing(points[0],points[1]))>2)continue;
    version=GROUND_VERSION;departure={mode:"rollout"};
   }else if(stand.parkingVersion===2){if(!stand.accessPath?.length||metres(stand.accessPath.at(-1),points[0])>.2){countPerformance("trace-access-mismatch");continue;}version=GROUND_VERSION;const configured=standDeparturePreference(profile,airportId,stand.id),config=stand.requiresPushback?{...configured,mode:"pushback"}:stand.driveThrough?{mode:"rollout",directions:[]}:configured;
    if(config.mode==="rollout"){points.unshift(...stand.accessPath.slice(0,-1));if(turn(stand.heading,bearing(points[0],points[1]))>5)continue;departure={mode:"rollout"};}
    else{const push=mappedPushback(data,stand,path.nodes,runway.ident,config,modelId);if(!push){countPerformance("trace-mapped-pushback-null");continue;}countPerformance("trace-mapped-pushback-found");departure={mode:"pushback",side:push.side,reverse:push.reverse,tugServiceVersion:1};points.splice(0,points.length,...push.forward);}
   }
   const approachHeading=bearing(points.at(-2),c.entry),runwayHeading=bearing(c.entry,runway.opposite),entryAngle=turn(approachHeading,runwayHeading);
   // No reverse-direction or near U-turn entries. Continue forward on selected runway centerline.
   if(entryAngle>105){countPerformance("trace-entry-angle-rejected");continue;}
   const lineUp=offset(c.entry,runwayHeading,Math.min(85,c.remaining*1852*.025)/1852);
   const remaining=distance(lineUp,runway.opposite);
   if(remaining<c.remaining*.95){countPerformance("trace-remaining-runway-rejected");continue;}
   points.push(lineUp);
   countPerformance("trace-ground-plan-attempt");const plan=buildGroundPlan(points,speedKt,version,modelId,departure,dynamicsVersion);countPerformance("trace-ground-plan-built");
   const compact=departure?.mode==="pushback"&&compactPushbackEligible(data,modelId);
   // Rank by the physical tug + taxi distance, rather than the graph path
   // alone (which misses a reverse reposition and the return to the join).
   const total=compact?[departure.reverse,points].reduce((n,ps)=>n+ps.slice(1).reduce((s,q,i)=>s+metres(ps[i],q),0),0):0;
   const score=(option.mode==="network"||option.operatingNetwork?path.routingCost??path.distanceM:path.distanceM)+c.ahead*1852*3+(compact?total-path.distanceM:0);
   const fixedRank=option.rank,corridorRank=path.corridorPreserved===false?-1:0;
   const alignedHeading=bearing(lineUp,runway.opposite),components=windComponents(alignedHeading,runway.wind);
   const candidate={score,corridorRank,fixed:option.mode==="full",fixedRank,path,runwayNodeId:c.node,ground:{version,modelId,...(dynamicsVersion?{dynamicsVersion}:{}),standId:stand.id,points,speedKt,durationMs:plan.durationMs,taxiRoute:taxiRouteInfo(path,option,options[0],data),...(departure?{departure}:{})},runway:{...runway,threshold:lineUp,heading:alignedHeading,headwindKt:components?.headwindKt??null,crosswindKt:components?.crosswindKt??null,lengthFt:runway.lengthFt*Math.min(1,remaining/length)}};
   if(accept&&!accept(candidate)){countPerformance("trace-final-handoff-rejected");continue;}countPerformance("trace-candidate-accepted");
   const prior=alternatives.get(c.node);if(!prior||fixedRank>prior.fixedRank||fixedRank===prior.fixedRank&&(corridorRank>prior.corridorRank||corridorRank===prior.corridorRank&&score<prior.score))alternatives.set(c.node,candidate);
   if(!best||fixedRank>best.fixedRank||fixedRank===best.fixedRank&&(corridorRank>best.corridorRank||corridorRank===best.corridorRank&&score<best.score))best=candidate;
   solved=true;if(!compact)break;
   }catch(e){countPerformance("trace-branch-exception:"+String(e?.message??e));}}
  }catch(e){countPerformance("trace-initial-exception:"+String(e?.message??e));}
  if(solved)solvedRank=option.rank;
  }
 }
 return best?{...best,alternatives:[...alternatives.values()].filter(x=>x!==best)}:null;
}
export function withTaxiControl(g,scale){
 if(g.runwayHold)throw Error("Cannot time-scale runway hold");
 const plan=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0);
 const {durationMs,...trafficControl}=taxiControlTiming(plan,g.version,scale);
 return {...g,durationMs,trafficControl};
}
export function withRunwayHold(g,partIndex,fraction,waitMs,kind="runway"){
 if(g.version!==4||g.trafficControl)throw Error("Unsupported runway hold base");
 const base=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0);
 if(!["runway","junction"].includes(kind))throw Error("Invalid hold kind");
 const runwayHold=appendHold(g.runwayHold,partIndex,fraction,waitMs,kind,base.durationMs);
 const plan=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,runwayHold);
 return {...g,durationMs:plan.durationMs,runwayHold};
}
export function validateGroundDeparture(raw,flight){
 if(![1,2,3,GROUND_VERSION].includes(raw?.version)||typeof raw.standId!=="string"||! /^(node|way)\/[1-9][0-9]{0,15}$/.test(raw.standId)||!flight.runwayPlan?.departure||!flight.motionProfile)throw Error("Invalid outbound ground profile");
 if(raw.version>=3&&(!groundSpeedProfile(raw.modelId)||raw.modelId!==flight.motionProfile.modelId))throw Error("Ground model mismatch");
 const dynamicsVersion=validateTaxiDynamicsVersion(raw.dynamicsVersion,raw.modelId);
 if(dynamicsVersion&&raw.version<3)throw Error("Taxi dynamics incompatible with legacy ground plan");
 const hold=raw.runwayHold==null?null:normalizeHold(raw.runwayHold);
 if(hold&&(raw.version!==4||raw.trafficControl))throw Error("Invalid runway hold snapshot");
 const base=buildGroundPlan(raw.points,raw.speedKt,raw.version,raw.modelId,raw.departure,dynamicsVersion);
 if(hold&&hold.plannedMs!==base.durationMs)throw Error("Invalid runway hold baseline");
 const plan=hold?buildGroundPlan(raw.points,raw.speedKt,raw.version,raw.modelId,raw.departure,dynamicsVersion,hold):base;
 if(raw.version===4&&raw.departure.tugServiceVersion!=null&&(raw.departure.mode!=="pushback"||raw.departure.tugServiceVersion!==1))throw Error("Invalid tug service version");
 if(raw.version===4){const start=raw.departure.mode==="pushback"?raw.departure.reverse[0]:raw.points[0];if(!flight.gates.departure.position||metres(start,flight.gates.departure.position)>.1)throw Error("Departure stand origin mismatch");}
 const controlled=raw.trafficControl==null?null:taxiControlTiming(plan,raw.version,raw.trafficControl.scale);
 if(controlled&&(raw.trafficControl.version!==1||raw.trafficControl.plannedMs!==controlled.plannedMs||raw.trafficControl.pushMs!==controlled.pushMs))throw Error("Invalid saved traffic control");
 if(raw.durationMs!==(controlled?.durationMs??plan.durationMs)||metres(raw.points.at(-1),flight.runwayPlan.departure.threshold)>.1||flight.gates?.departure?.id!==raw.standId)throw Error("Ground path endpoint, stand or duration mismatch");
 return {version:raw.version,...(dynamicsVersion?{dynamicsVersion}:{}),...(raw.version>=3?{modelId:raw.modelId}:{}),...(raw.version===4?{departure:raw.departure.mode==="rollout"?{mode:"rollout"}:{mode:"pushback",side:raw.departure.side,reverse:raw.departure.reverse.map(p=>({lat:p.lat,lng:p.lng})),...(raw.departure.tugServiceVersion===1?{tugServiceVersion:1}:{})}}:{}),...validateTaxiRouteInfo(raw.taxiRoute),standId:raw.standId,points:raw.points.map(p=>({lat:p.lat,lng:p.lng})),speedKt:raw.speedKt,durationMs:controlled?.durationMs??plan.durationMs,...(hold?{runwayHold:hold}:{}),...(controlled?{trafficControl:{version:1,scale:controlled.scale,plannedMs:controlled.plannedMs,pushMs:controlled.pushMs}}:{})};
}
const memo=new WeakMap();
export function groundDeparturePosition(f,now){
 const g=f.groundDeparture;if(!g)return null;let plan=memo.get(g);
 if(!plan){plan=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,g.dynamicsVersion??0,g.runwayHold??null);memo.set(g,plan);}
 if(g.version===2||g.version===3||g.version===4){const clock=controlledTaxiTime(g.trafficControl,now-f.departure),p=g.version===4?standDeparturePosition(plan,clock.elapsed):smoothGroundPosition(plan,clock.elapsed),alt=f.origin.elevationFt;return {...p,groundSpeedKt:p.groundSpeedKt*clock.scale,runway:f.runwayPlan.departure.ident,altitudeFt:Number.isFinite(alt)?alt:0,altitudeReference:Number.isFinite(alt)?"MSL":"REL",altitudeEstimated:true,aglFt:0,airborne:false,motionSource:"ground"};}
 const t=clamp((now-f.departure)/1000,0,plan.durationMs/1000),s=plan.segments.find(s=>t<s.end)||plan.segments.at(-1),u=clamp((t-s.start)/s.seconds,0,1),v=s.v0+(s.v1-s.v0)*u;
 const denom=(s.v0+s.v1)/2,frac=denom>0?(s.v0*u+(s.v1-s.v0)*u*u/2)/denom:u;
 const p=interpolate(s.a,s.b,frac),alt=f.origin.elevationFt;
 return {...p,heading:angleLerp(s.heading0,s.heading1,u),phase:s.phase,runway:f.runwayPlan.departure.ident,groundSpeedKt:v/KT,altitudeFt:Number.isFinite(alt)?alt:0,altitudeReference:Number.isFinite(alt)?"MSL":"REL",altitudeEstimated:true,airborne:false,motionSource:"ground"};
}
