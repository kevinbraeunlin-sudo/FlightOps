// Explicit, isolated X-Plane-to-POE departure handoff. Not a production pack,
// not another movement controller, and never an authorization to enter a runway.
import {buildXpBaselineMovement,xpBaselineDepartureTrials} from "./xplaneBaselineMovement.js";
import {xpContourSurface} from "./xplaneFleetContourAudit.js";
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from "./liveAircraftGround.js";
import {distance,bearing,interpolate} from "./runwayPlanning.js";
import {towerPlan} from "./progressiveTower.js";
import {verifyXpDepartureCrossings,xpDepartureBlockedRunwayNodes} from "./xpDepartureCrossingPreflight.js";
import {computeTaxiRoute,runwayConnections} from "./taxiRouting.js";
import {surfaceEdgeAllowed,surfaceRunwayAllowed,requiredDepartureTow} from "./airportSurfacePolicy.js";
import {taxiRouteInfo} from "./groundTraffic.js";
import {xpDepartureCase} from "./xpStagingCases.js";

const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((a-b+540)%360-180);
const point=c=>({lat:c[1],lng:c[0]});
const coord=n=>({lat:n.lat,lng:n.lon});
const samePose=(a,b)=>a&&b&&metres(a,b)<=.1&&turn(a.heading,b.heading)<=5;
const blocked=(stand,reason)=>({stage:"Blocked",stand,reason});
const isStaging=data=>data?.source==="x-plane-apt.dat"&&data.eligibleForProduction===false;

function pavementClear(path,limit,surface,allowRunway=false){
 // Recheck the native smoothed path, not only the original preview samples.
 for(let s=0;s<limit;s+=1){
  const p=livePose(path,s);
  if(!surface.paved(surface.xy([p.lng,p.lat]))&&!(allowRunway&&surface.runway(surface.xy([p.lng,p.lat]))))return false;
 }
 const p=livePose(path,limit);
 return surface.paved(surface.xy([p.lng,p.lat]))||allowRunway&&surface.runway(surface.xy([p.lng,p.lat]));
}

// Source runway endpoints are physical pavement ends (departure). Landing
// displacement must be handled separately by the later arrival integration.
export function xpDepartureRunways(source){
 return source.runways.map(r=>({le:r.ends[0].ident,he:r.ends[1].ident,lePoint:point(r.ends[0].coordinates),hePoint:point(r.ends[1].coordinates),lengthFt:distance(point(r.ends[0].coordinates),point(r.ends[1].coordinates))*6076.12,leDisplacedM:r.ends[0].displacedM,heDisplacedM:r.ends[1].displacedM,surface:r.surface==="1"?"ASP":r.surface==="2"?"CON":"",closed:false}));
}
// Shared intersection logic: actual remaining runway is evaluated by native Tower.
export function mappedLineUp(data,candidate,network,points,source,runwayEnd){
 const feature=data.features.find(f=>f.id===candidate.runwayId),raw=source.runways.find(r=>r.ends.some(e=>e.ident===runwayEnd));
 if(!feature||!raw)throw Error("Missing mapped runway");
 const threshold=point(raw.ends.find(e=>e.ident===runwayEnd).coordinates),opposite=point(raw.ends.find(e=>e.ident!==runwayEnd).coordinates);
 const entry=points.at(-1),length=metres(threshold,opposite),remaining=metres(entry,opposite);
 if(!Number.isFinite(remaining)||remaining<=0||Math.abs(metres(threshold,entry)+remaining-length)>1)throw Error("Entry is not on physical runway axis");
 const nodes=feature.nodeIds,i=nodes.indexOf(network.runwayNodeId),heading=bearing(entry,opposite);
 if(i<0)throw Error("Entry absent from mapped runway chain");
 if(turn(bearing(points.at(-2),entry),heading)>105)throw Error("Runway entry requires excessive turn");
 const next=[nodes[i-1],nodes[i+1]].filter(n=>n!=null).find(n=>{const p=coord(data.graph.nodes[n]);return metres(p,opposite)<remaining&&turn(bearing(entry,p),heading)<2&&data.graph.edges.some(e=>e.kind==="runway"&&(e.from===network.runwayNodeId&&e.to===n||e.oneway!=="yes"&&e.to===network.runwayNodeId&&e.from===n));});
 if(next==null)throw Error("No mapped forward runway continuation");
 // Stay on the exact mapped runway chain, continuing across consecutive
 // short segments as needed. No invented taxi link or threshold snap.
 const dir=nodes.indexOf(next)-i,line=[...points];let budget=85;
 for(let j=i+dir;j>=0&&j<nodes.length&&budget>0;j+=dir){
  const from=nodes[j-dir],to=nodes[j],a=line.at(-1),q=coord(data.graph.nodes[to]),m=metres(a,q);
  if(m<.05||turn(bearing(a,q),heading)>2||!data.graph.edges.some(e=>e.kind==="runway"&&(e.from===from&&e.to===to||e.oneway!=="yes"&&e.to===from&&e.from===to)))return null;
  if(m>=budget){line.push(interpolate(a,q,budget/m));budget=0;}else{line.push(q);budget-=m;}
 }
 if(budget!==0)throw Error("Insufficient mapped runway for alignment");
 return line;
}

export function stageXpPoeDeparture(data,source,preview,{standId=null,runwayEnd="05R",towerTrial=false,modelId="a320-200",departureTrials:preparedTrials=null,departureWaypointNodeIds=null}={}){

 if(!isStaging(data))throw Error("Explicit X-Plane staging pack required");
 const airport={id:data.airportId,icao:data.code,lat:data.lat,lng:data.lng};
 const surface=xpContourSurface(preview,airport),barriers=runwayBarriers(data,airport);
 const failures=[];
 const departureTrials=preparedTrials??xpBaselineDepartureTrials(data,source,preview,modelId);
 const choices=standId?[standId]:[...new Set(departureTrials.map(a=>a.standId))];
 if(standId&&!departureTrials.some(a=>a.standId===standId))failures.push({standId,reason:"No verified pushback candidate"});
 // Preserve established no-crossing routes first. Only if none pass the
 // full native preflight, try directed taxi edges through foreign runway
 // connection nodes. No longitudinal runway graph edges or size waiver.
 for(const allowDepartureCrossings of towerTrial?[false,true]:[false])for(const id of choices)for(const trial of departureTrials.filter(a=>a.standId===id)){
  const rawStand=source.stands[Number(id.split("/")[1])];
  if(requiredDepartureTow(airport,{label:rawStand?.name},modelId)){failures.push({standId:id,reason:"Special towing procedure required; verified release not configured"});continue;}
  const candidate=buildXpBaselineMovement(data,source,preview,{standId:id,runwayEnd,modelId,departureTrials:[trial],departureOnly:towerTrial,includeDepartureAlternatives:towerTrial,departureWaypointNodeIds,allowDepartureCrossings});
  if(candidate.status!=="baseline-paths-ready"){failures.push({standId:id,reason:"No connected baseline path",details:candidate.failures});continue;}
  const {departure}=candidate,raw=source.stands[Number(id.split("/")[1])];
  if(candidate.modelId!==modelId)throw Error("Staged departure model mismatch");
  for(const entry of towerTrial?departure.alternatives:[departure.network])try{
   const reverse=departure.pushback.map(p=>point(p.coordinates)),local=departure.taxiOut.map(p=>point(p.coordinates)),network=entry.path;
   const nodePoints=network.nodes.map(n=>coord(data.graph.nodes[n]));
   if(metres(local.at(-1),nodePoints[0])>.1)throw Error("Local-to-network join mismatch");
   let points=[...local,...nodePoints.slice(1)];
   if(towerTrial){points=mappedLineUp(data,candidate,entry,points,source,runwayEnd);if(!points)throw Error("No mapped forward runway line-up");}
   const stand={id,label:raw.name,position:point(raw.coordinates),heading:raw.headingTrue};
   const push=liveGroundPath(reverse,modelId,22.5,true),taxi=liveGroundPath(points,modelId,22.5);
   const pushLimit=liveRunwayLimit(push,barriers,airport,null,0,true),taxiLimit=liveRunwayLimit(taxi,barriers,airport,runwayEnd);
   if(!samePose(livePose(push,0),{...stand.position,heading:stand.heading}))throw Error("Native pushback does not match parked pose");
   if(!samePose(livePose(push,push.length),livePose(taxi,0)))throw Error("Native taxi does not match actual pushback release");
   if(pushLimit.kind!=="pushback complete"||pushLimit.distance!==push.length)throw Error("Pushback runway protection: "+pushLimit.kind);
   const verification=allowDepartureCrossings?verifyXpDepartureCrossings(taxi,barriers,airport,runwayEnd):null;
   const finalHold=verification?.status==="verified"?verification.hold:taxiLimit;
   if(allowDepartureCrossings&&verification.status!=="verified")throw Error("Taxi crossing preflight: "+verification.reason);
   if(finalHold.kind!=="holding point"||taxiLimit.distance<.1)throw Error("Taxi runway protection: "+taxiLimit.kind);
   if(!pavementClear(push,push.length,surface)||!pavementClear(taxi,taxiLimit.distance,surface))throw Error("Native centerline off mapped pavement before hold");
   let takeoff=null;
   if(towerTrial){
    if(!pavementClear(taxi,taxi.length,surface,true))throw Error("Native line-up centerline outside mapped pavement");
    // Pure geometric preflight uses exactly the normal Tower planner;
    // actual clearance/roll/OFF are generated only by the live lifecycle.
    const environmentAt=at=>({wall:at,runways:{[airport.id]:xpDepartureRunways(source)},winds:{}});
    const plan=towerPlan({profile:{homebase:airport},environmentAt},{origin:airport,destination:livePose(taxi,taxi.length)},{modelId},{taxi:{runwayEnd},motion:{kind:"holding point",complete:true,v:0,s:finalHold.distance}},taxi,barriers,0);
    if(!plan)throw Error("Native Tower rejected alignment, remaining runway or protected corridor");
    takeoff={remainingM:metres(plan.start,plan.runwayEndPoint),modeledRollM:plan.perf.rollM};
   }
   return {status:"ready",towerTrial,...(takeoff?{takeoff}:{}),airportId:data.airportId,code:data.code,fetchedAt:data.fetchedAt,modelId,stand,runwayEnd,reverse,taxi:{points,speedKt:22.5,runwayEnd,runwayNodeId:entry.runwayNodeId,distanceM:taxi.length,mappedNodes:[...network.nodes],crossingPreflight:verification?.crossings??[],routingMode:allowDepartureCrossings?"verified-crossing-fallback":"direct-without-crossing",...(departureWaypointNodeIds!==null?{waypointNodeIds:[...departureWaypointNodeIds]}:{}),route:taxiRouteInfo(network,{rank:0,wayIds:[]},undefined,data)},failures,operational:false,productionReady:false};
  }catch(e){failures.push({standId:id,runwayNodeId:entry.runwayNodeId,allowDepartureCrossings,reason:String(e?.message||e)});}
 }
 return {status:"blocked",airportId:data.airportId,modelId,runwayEnd,failures,operational:false,productionReady:false};
}

// Explicit staged route scopes only; no production permission is conferred.
export function xpStagingRouteSupported(origin,destination,arrivalTaxi){
 return origin==="MMMX"&&destination==="MMMY"||origin==="MMMY"&&destination==="MMMX"&&arrivalTaxi===true||
 arrivalTaxi===true&&(origin==="MMMX"&&destination==="EDDM"||origin==="EDDM"&&destination==="MMMX"||
  // Additional isolated, canonical-airport endurance routes. This only
  // enables staged validation; admission still requires matched packs,
  // procedure, model, stand, controller and explicit isolated scope.
  origin==="EIDW"&&["EGPH","EDDM"].includes(destination)||destination==="EIDW"&&["EGPH","EDDM"].includes(origin));
}
function admission(ctx,route,modelId,stand,runways){
 const d=ctx.data,selected=xpDepartureCase(ctx,route,modelId,stand);
 if(!selected)return null;
 const {departure:p,air,arrival}=selected;
 // Explicit isolated air or landing/exit exercise; no production admission.
 // Require the matched staged destination, airport scopes and exact owner-selected flight.
 const target=ctx.groundByAirport?.[route.destination?.id];
 const airTrial=air?.operational===false&&air?.productionReady===false&&air.originId===d?.airportId&&air.destinationId===route.destination?.id&&air.modelId===modelId&&xpStagingRouteSupported(d?.code,target?.code,air?.arrivalTaxi)&&isStaging(target)&&target.airportId===route.destination?.id&&air.destinationFetchedAt===target.fetchedAt&&ctx.mappedAirports?.some(a=>a.id===target.airportId&&a.icao===target.code)&&ctx.departureEnabled===true&&ctx.centerEnabled===true&&ctx.approachEnabled===true;
 const arrivalTrial=airTrial&&air.arrivalTaxi===true&&ctx.taxiInEnabled===true&&arrival?.status==="ready"&&arrival.airportId===target.airportId&&arrival.icao===target.code&&arrival.fetchedAt===target.fetchedAt&&arrival.modelId===modelId&&arrival.operational===false&&arrival.productionReady===false;
 const landingTrial=airTrial&&air.landingAndExit===true&&ctx.landingEnabled===true&&ctx.runwayExitEnabled===true&&(ctx.taxiInEnabled===false&&ctx.earlyStandEnabled===false||arrivalTrial);
 return isStaging(d)&&(ctx.towerEnabled===false||ctx.towerEnabled===true&&p?.towerTrial===true&&(ctx.landingEnabled===false&&(ctx.departureEnabled===false||airTrial&&ctx.earlyStandEnabled===false)||landingTrial))&&p?.status==="ready"&&!requiredDepartureTow(d,stand,modelId)&&p.productionReady===false&&p.operational===false&&p.airportId===d.airportId&&p.code===d.code&&p.fetchedAt===d.fetchedAt&&route.origin.id===d.airportId&&modelId===p.modelId&&stand?.id===p.stand.id&&samePose({...stand.position,heading:stand.heading},{...p.stand.position,heading:p.stand.heading})&&runways.some(r=>r.ident===p.runwayEnd)?p:null;
}
export function prepareXpPoeGround(ctx,route,modelId,stand,at,runways){
 const p=admission(ctx,route,modelId,stand,runways);
 if(!p)return blocked(stand,"No admitted isolated X-Plane POE departure");
 // Native live lab owns tug service, actual OUT and the pushback movement.
 return {stage:"Pushback",mode:"pushback",stand,runwayEnd:p.runwayEnd,startedAt:at,reverse:p.reverse.map(x=>({...x})),speedKt:22.5,modelId,xpStaging:true};
}
export function completeXpPoePushback(ctx,route,modelId,g,at,pose,runways){
 const p=admission(ctx,route,modelId,g.stand,runways);
 const base={...g,pose,routeComputedAt:at,stage:"Blocked"};
 if(!p||g.xpStaging!==true||JSON.stringify(g.reverse)!==JSON.stringify(p.reverse))return {...base,reason:"X-Plane staging admission changed"};
 const path=liveGroundPath(p.taxi.points,modelId,p.taxi.speedKt);
 if(!pose||!Number.isFinite(pose.groundSpeedKt)||pose.groundSpeedKt>.001||!samePose(pose,livePose(path,0)))return {...base,reason:"Actual tug release does not match admitted forward path"};
 // Use the stopped aircraft's actual pose; the existing live Ground solver
 // performs taxi movement and stops at runway protection. No Tower clearance.
 return {...base,stage:"Taxi route ready",taxi:JSON.parse(JSON.stringify(p.taxi))};
}

// Native forward deadlock recovery is opt-in for source-pinned staged cases.
// Do not use legacy OSM routes or reconstruct an absent source preview.
// Same runway, no new crossing, no manual waypoint substitution.
export function planXpPoeRecovery(ctx,route,modelId,g,at,anchor,blockedEdges,runways){
 const data=ctx.data,origin=ctx.profile.homebase,old=g?.taxi,scope=ctx.xpRecoverySources?.[origin.id];
 if(!scope||scope.pack!==data||!scope.source||scope.preview?.airportId!==data.airportId||!isStaging(data)||
    g.xpStaging!==true||ctx.towerEnabled!==true||g.crossing||g.crossingContact?.controller==="Tower"||
    !["Taxi-out","Taxi route ready"].includes(g.stage)||!Number.isFinite(g.pose?.groundSpeedKt)||g.pose.groundSpeedKt>.001||
    !old||!anchor||!blockedEdges?.length||!old.route?.directedEdges?.length)return null;
 const p=admission(ctx,route,modelId,g.stand,runways);
 if(!p||!p.towerTrial||p.runwayEnd!==old.runwayEnd||p.taxi?.waypointNodeIds!=null||old.waypointNodeIds!=null||
    p.taxi?.crossingPreflight?.length||old.crossingPreflight?.length||
    !surfaceRunwayAllowed(data,old.runwayEnd,modelId))return null;
 const {source,preview}=scope;
 if(data.code!==(source.metadata?.icao_id||source.metadata?.icao_code||source.ident))return null;
 const runway=data.features.find(f=>f.id.startsWith("xp-runway/")&&f.kind==="runway"&&!f.area&&f.ref.split("/").includes(old.runwayEnd));
 const nodes=data.graph.nodes,atNode=nodes[anchor.nodeId],prefix=anchor.prefix;
 if(!runway||!atNode||!Array.isArray(prefix)||prefix.length<1||prefix.length>2||
    metres(prefix[0],g.pose)>.001||metres(prefix.at(-1),coord(atNode))>.001||
    data.features.some(f=>f.kind==="runway"&&f.nodeIds?.includes(anchor.nodeId)))return null;
 const blocked=new Set(blockedEdges),allowed=new Set(old.route.directedEdges);
 const directed=[];
 for(const e of data.graph.edges){
  if(!["taxiway","taxilane"].includes(e.kind)||!nodes[e.from]||!nodes[e.to])continue;
  const dir=String(e.oneway||"").toLowerCase();
  if(!["","no","0","false","yes","1","true","-1"].includes(dir))continue;
  if(dir!=="-1")directed.push(e);
  if(!["yes","1","true"].includes(dir))directed.push({...e,from:e.to,to:e.from});
 }
 // A partial prefix is part of the old directed edge, not a free connector.
 // Retain that edge in route metadata for subsequent recovery and forecasts.
 let prefixEdge=null;
 if(prefix.length===2){
  const matches=directed.filter(e=>{
   const a=coord(nodes[e.from]),b=coord(nodes[e.to]),key=e.from+":"+e.to;
   const length=metres(a,b),da=metres(a,g.pose),db=metres(g.pose,b);
   return e.to===anchor.nodeId&&allowed.has(key)&&!blocked.has(key)&&surfaceEdgeAllowed(data,e,modelId)&&
    da>0&&db>=1&&da<length&&db<length&&Math.abs(da+db-length)<.002&&
    da*Math.abs(Math.sin(turn(bearing(a,g.pose),bearing(a,b))*Math.PI/180))<=.02&&turn(g.pose.heading,bearing(g.pose,b))<=2;
  });
  if(matches.length!==1)return null;
  prefixEdge=matches[0];
 }
 const heading=prefix.length===2?bearing(prefix[0],prefix[1]):g.pose.heading;
 for(const e of directed)if(e.from===anchor.nodeId&&turn(heading,bearing(coord(atNode),coord(nodes[e.to])))>(prefixEdge?90:.1))blocked.add(e.from+":"+e.to);
 // The stand ID is unchanged. This temporary routing view only sets the
 // current graph start, as in native departure preflight; the source graph,
 // original stand and occupancy are never edited.
 const positions=data.graph.positions;
 if(!positions?.some(s=>s.featureId===g.stand.id))return null;
 const routing={...data,graph:{...data.graph,positions:positions.map(s=>s.featureId===g.stand.id?{...s,connectedNodeIds:[anchor.nodeId]}:s)}};
 const surface=xpContourSurface(preview,origin),barriers=runwayBarriers(data,origin),speed=old.speedKt;
 const candidates=[];
 for(const entry of runwayConnections(data,runway.id).sort((a,b)=>Number(b===old.runwayNodeId)-Number(a===old.runwayNodeId)||a-b).slice(0,24)){
  try{
   const network=computeTaxiRoute(routing,{direction:"departure",standId:g.stand.id,modelId,runwayId:runway.id,runwayEnd:old.runwayEnd,runwayNodeId:entry,routeMode:"network",wayIds:[],speedKt:speed,blockedEdges:[...blocked],blockedNodeIds:xpDepartureBlockedRunwayNodes(data,runway,entry,false)});
   if(network.nodes[0]!==anchor.nodeId||network.nodes.at(-1)!==entry||network.nodes.length<2||prefixEdge&&network.nodes.includes(prefixEdge.from))continue;
   const points=mappedLineUp(data,{runwayId:runway.id},{runwayNodeId:entry},[...prefix,...network.nodes.slice(1).map(n=>coord(nodes[n]))],source,old.runwayEnd);
   if(!points||JSON.stringify(points)===JSON.stringify(old.points))continue;
   const path=liveGroundPath(points,modelId,speed,false,false,old.maxTaxiSpeedKt??null),start=livePose(path,0);
   if(metres(start,g.pose)>.001||turn(start.heading,g.pose.heading)>.1)continue;
   const limit=liveRunwayLimit(path,barriers,origin,old.runwayEnd);
   if(limit.kind!=="holding point"||limit.distance<10||!pavementClear(path,limit.distance,surface)||!pavementClear(path,path.length,surface,true))continue;
   const preflight=towerPlan(ctx,route,{modelId},{taxi:{runwayEnd:old.runwayEnd},motion:{kind:"holding point",complete:true,v:0,s:limit.distance}},path,barriers,at);
   if(!preflight)continue;
   const meta=prefixEdge?{...network,nodes:[prefixEdge.from,...network.nodes],edges:[prefixEdge,...network.edges]}:network;
   candidates.push({points,speedKt:speed,runwayEnd:old.runwayEnd,runwayNodeId:entry,distanceM:path.length,mappedNodes:meta.nodes,crossingPreflight:[],routingMode:"verified-forward-recovery",...(old.maxTaxiSpeedKt!=null?{maxTaxiSpeedKt:old.maxTaxiSpeedKt}:{}),route:{...taxiRouteInfo(meta,{rank:0,wayIds:[]},undefined,data),status:"traffic-alternative"}});
  }catch{}
 }
 return candidates.sort((a,b)=>a.distanceM-b.distanceM||a.runwayNodeId-b.runwayNodeId)[0]??null;
}
