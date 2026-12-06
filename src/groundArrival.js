import {taxiRouteInfo,validateTaxiRouteInfo,trafficAlternative} from "./groundTraffic.js";
// Version 1 mapped arrival snapshot. Provisional game physics, not real landing performance.
import {bearing,distance,interpolate} from "./runwayPlanning.js";
import {computeTaxiRoute,runwayConnections,taxiPreferenceOptions,DEFAULT_TAXI_SPEED} from "./taxiRouting.js";
import {operatingTaxiOptions,mergeOperatingTaxiOptions,operatingStandIds} from "./airportOperatingProfiles.js";
import {airportPreference} from "./airportPreferences.js";
import {createGroundPlanCache} from "./groundPlanCache.js";
import {buildSmoothGroundPlan,smoothGroundPosition} from "./smoothGroundMotion.js";
import {casToTas,performanceProfile} from "./flightPerformance.js";
import {selectStand,validateStand} from "./gatePlanning.js";
export const ARRIVAL_VERSION=2;
const RUNWAY_EXIT_LEAD_M=220;
const KT=.514444,metres=(a,b)=>distance(a,b)*1852,coord=p=>({lat:p.lat,lng:p.lon});
const angle=(a,b)=>Math.abs((b-a+540)%360-180);
const point=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
const arrivalCache=createGroundPlanCache();
export function planGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt=0,routeId=null,traffic=null,start=null){
 if(!data||!stand||!runway)return null;
 const base=arrivalCache.get(data,[airportId,modelId,stand,runway,elevationFt,routeId,airportPreference(profile,airportId)],()=>solveGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt,routeId));
 return trafficAlternative(base,traffic,start,blocked=>solveGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt,routeId,blocked));
}
function solveGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt,routeId,trafficBlocks=[]){
 if(!data||!runway||!stand?.position||!stand.accessPath?.length||!stand.nodeId||!performanceProfile(modelId))return null;
 const pref=airportPreference(profile,airportId).taxiRoutes||[],length=distance(runway.threshold,runway.opposite),candidates=[];
 if(length<=0)return null;
 const touchdownSpeed=casToTas(performanceProfile(modelId).approachIAS,elevationFt||0)*KT;
 const runwayEdges=new Set(data.graph.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from+":"+e.to,e.to+":"+e.from]));
 for(const edge of trafficBlocks)runwayEdges.add(edge);
 const source={...data,graph:{...data.graph,positions:data.graph.positions.map(p=>p.featureId===stand.id?{...p,connectedNodeIds:p.connectedNodeIds.filter(n=>n===stand.nodeId)}:p)}};
 for(const rw of data.features||[]){
  if(rw.kind!=="runway"||rw.area||!String(rw.ref||"").toUpperCase().split(/[\s/;,]+/).includes(runway.ident))continue;
  for(const node of runwayConnections(data,rw.id)){
   const n=data.graph.nodes[node];if(!n)continue;const entry=coord(n),ahead=distance(runway.threshold,entry),remaining=distance(entry,runway.opposite);
   if(ahead+remaining-length>.012||ahead>length||remaining>length||ahead*1852-RUNWAY_EXIT_LEAD_M<Math.max(0,(touchdownSpeed**2-(30*KT)**2)/(2*2.5))||remaining<.005)continue;
   candidates.push({rw,node,entry,ahead});
  }
 }
 candidates.sort((a,b)=>a.ahead-b.ahead||a.node-b.node);
 let best=null;
 for(const c of candidates.slice(0,24)){
  const request={direction:"arrival",modelId,runwayId:c.rw.id,runwayEnd:runway.ident,standId:stand.id,runwayNodeId:c.node,routeId};
  let solvedRank=null;
  const options=mergeOperatingTaxiOptions(taxiPreferenceOptions(pref,request),operatingTaxiOptions(profile,airportId,"arrival",runway,stand.id,modelId));
  for(const option of options){if(solvedRank!==null&&option.rank<solvedRank)break;const speedKt=option.speedKt;
  try{
   const path=computeTaxiRoute(source,{...request,routeMode:option.mode,wayIds:option.wayIds,operatingNetwork:option.operatingNetwork,programmedSegment:option.programmedSegment,speedKt,blockedNodeIds:c.rw.nodeIds.filter(n=>n!==c.node),blockedEdges:runwayEdges});
   const points=path.nodes.map(id=>coord(data.graph.nodes[id]));
   if(points.length<2||metres(points.at(-1),stand.accessPath.at(-1))>.2)continue;
   const start=interpolate(runway.threshold,c.entry,1-RUNWAY_EXIT_LEAD_M/(c.ahead*1852));
   if(angle(bearing(start,c.entry),bearing(c.entry,points[1]))>105)continue;
   points.unshift(start);points.push(...stand.accessPath.slice(0,-1).reverse());
   const plan=buildSmoothGroundPlan(points,speedKt,modelId,true,null,ARRIVAL_VERSION);
   if(plan.entrySpeedKt<29.99)continue;
   const score=plan.durationMs/1000+metres(runway.threshold,start)/(touchdownSpeed+plan.entrySpeedKt*KT)*2;
   const fixedRank=option.rank,corridorRank=path.corridorPreserved===false?-1:0;
   if(!best||fixedRank>best.fixedRank||fixedRank===best.fixedRank&&(corridorRank>best.corridorRank||corridorRank===best.corridorRank&&(c.ahead<best.exitDistance-.005||Math.abs(c.ahead-best.exitDistance)<=.005&&score<best.score)))best={score,corridorRank,exitDistance:c.ahead,fixed:option.mode==="full",fixedRank,ground:{version:ARRIVAL_VERSION,modelId,stand:validateStand(stand),points,speedKt,entrySpeedKt:plan.entrySpeedKt,durationMs:plan.durationMs,taxiRoute:taxiRouteInfo(path,option,options[0],data)}};
   solvedRank=option.rank;
  }catch{}
  }
 }
 return best?.ground||null;
}
export function chooseGroundArrival(data,profile,airport,aircraft,runway,gateState,eta,routeId=null,traffic=null,allocationKey=null){
 let remaining=[...(gateState.stands||[])].filter(s=>s.position&&s.accessPath?.length);
 for(let i=0;remaining.length&&i<32;i++){
  const stand=selectStand(profile,airport.id,aircraft.id,eta,remaining,gateState.occupied||[],gateState.reservations||[],[],null,eta,routeId,operatingStandIds(profile,airport.id,"arrival",runway,aircraft.modelId),allocationKey);
  if(!stand)break;
  const path=planGroundArrival(data,profile,airport.id,aircraft.modelId,stand,runway,airport.elevationFt,routeId,traffic,eta);
  if(path)return path;
  remaining=remaining.filter(s=>s.id!==stand.id);
 }
 return {version:1,blocked:true};
}
export function validateGroundArrival(raw,flight){
 if(![1,ARRIVAL_VERSION].includes(raw?.version)||!flight.runwayPlan?.arrival||!flight.motionProfile)throw Error("Invalid ground arrival");
 if(raw.blocked===true)return {version:1,blocked:true};
 const stand=validateStand(raw.stand),rw=flight.runwayPlan.arrival;
 if(!stand?.position||!stand.accessPath?.length||raw.modelId!==flight.motionProfile.modelId||!Array.isArray(raw.points)||raw.points.some(p=>!point(p)))throw Error("Invalid mapped arrival");
 const plan=buildSmoothGroundPlan(raw.points,raw.speedKt,raw.modelId,true,null,raw.version);
 const start=raw.points[0],d=distance(rw.threshold,start),len=distance(rw.threshold,rw.opposite);
 if(d<=0||d>=len||d+distance(start,rw.opposite)-len>.0001||angle(bearing(rw.threshold,start),bearing(start,raw.points[1]))>.1||metres(raw.points.at(-1),stand.position)>.1||raw.durationMs!==plan.durationMs||Math.abs(raw.entrySpeedKt-plan.entrySpeedKt)>1e-8||!Number.isFinite(raw.entrySpeedKt))throw Error("Arrival geometry, speed or duration mismatch");
 if(flight.gates?.arrival?.id!==stand.id&&flight.gates?.status!=="unavailable")throw Error("Arrival stand mismatch");
 return {version:raw.version,modelId:raw.modelId,...validateTaxiRouteInfo(raw.taxiRoute),stand,points:raw.points.map(p=>({lat:p.lat,lng:p.lng})),speedKt:raw.speedKt,entrySpeedKt:plan.entrySpeedKt,durationMs:plan.durationMs};
}
const memo=new WeakMap();
export function groundArrivalPosition(f,now){
 const g=f.groundArrival;let p=memo.get(g);
 if(!p){p=buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version);memo.set(g,p);}
 const elapsed=now-(f.arrival-g.durationMs),pos=elapsed>=g.durationMs?{...g.stand.position,heading:g.stand.heading,phase:"Taxi-in",groundSpeedKt:0}:smoothGroundPosition(p,elapsed),alt=f.destination.elevationFt;
 return {...pos,airborne:false,aglFt:0,runway:f.runwayPlan.arrival.ident,altitudeFt:Number.isFinite(alt)?alt:0,altitudeReference:Number.isFinite(alt)?"MSL":"REL",altitudeEstimated:true,motionSource:"ground"};
}
