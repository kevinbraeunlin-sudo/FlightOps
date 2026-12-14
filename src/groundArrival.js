import {mexicoAlternateStands} from "./mmmxStands.js";
import {dynamicTaxiAlternative} from "./dynamicTaxiRouting.js";
import {validateTaxiDynamicsVersion} from "./taxiDynamics.js";
import {landingBrakePlan,arrivalCandidateBetter} from "./landingBrake.js";
import {standRoutingSource} from "./standLeadIn.js";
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
export const ARRIVAL_VERSION=3;
const RUNWAY_EXIT_LEAD_M=220;
const KT=.514444,metres=(a,b)=>distance(a,b)*1852,coord=p=>({lat:p.lat,lng:p.lon});
const angle=(a,b)=>Math.abs((b-a+540)%360-180);
const point=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
const arrivalCache=createGroundPlanCache();
export function planGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt=0,routeId=null,traffic=null,start=null,dynamicsVersion=0,dynamicRouting=false){
 if(!data||!stand||!runway)return null;
 const base=arrivalCache.get(data,[airportId,modelId,stand,runway,elevationFt,routeId,dynamicsVersion,airportPreference(profile,airportId)],()=>solveGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt,routeId,[],dynamicsVersion));
 const solve=blocked=>solveGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt,routeId,blocked,dynamicsVersion);
 if(dynamicRouting){const chosen=dynamicTaxiAlternative(base,traffic,start,solve);if(!chosen||chosen!==base)return chosen;}
 return trafficAlternative(base,traffic,start,solve);
}
function solveGroundArrival(data,profile,airportId,modelId,stand,runway,elevationFt,routeId,trafficBlocks=[],dynamicsVersion=0){
 const attempt=s=>solveGroundArrivalSingle(data,profile,airportId,modelId,s,runway,elevationFt,routeId,trafficBlocks,dynamicsVersion);
 const primary=attempt(stand);if(primary)return primary;
 for(const alternate of mexicoAlternateStands(data,stand)){const result=attempt(alternate);if(result)return result;}
 return null;
}
function solveGroundArrivalSingle(data,profile,airportId,modelId,stand,runway,elevationFt,routeId,trafficBlocks=[],dynamicsVersion=0){
 if(!data||!runway||!stand?.position||!stand.accessPath?.length||!stand.nodeId||!performanceProfile(modelId))return null;
 const pref=airportPreference(profile,airportId).taxiRoutes||[],length=distance(runway.threshold,runway.opposite),candidates=[];
 if(length<=0)return null;
 const touchdownKt=casToTas(performanceProfile(modelId).approachIAS,elevationFt||0);
 const runwayEdges=new Set(data.graph.edges.filter(e=>e.kind==="runway").flatMap(e=>[e.from+":"+e.to,e.to+":"+e.from]));
 for(const edge of trafficBlocks)runwayEdges.add(edge);
 const source=standRoutingSource(data,stand,"arrival"),accessPath=stand.driveThrough?stand.arrivalAccessPath:stand.accessPath;
 for(const rw of data.features||[]){
  if(rw.kind!=="runway"||rw.area||!String(rw.ref||"").toUpperCase().split(/[\s/;,]+/).includes(runway.ident))continue;
  for(const node of runwayConnections(data,rw.id)){
   const n=data.graph.nodes[node];if(!n)continue;const entry=coord(n),ahead=distance(runway.threshold,entry),remaining=distance(entry,runway.opposite);
   if(ahead+remaining-length>.012||ahead>length||remaining>length||!landingBrakePlan(ahead*1852-RUNWAY_EXIT_LEAD_M,touchdownKt)||remaining<.005)continue;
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
   if(points.length<2||metres(points.at(-1),accessPath.at(-1))>.2)continue;
   const start=interpolate(runway.threshold,c.entry,1-RUNWAY_EXIT_LEAD_M/(c.ahead*1852));
   if(angle(bearing(start,c.entry),bearing(c.entry,points[1]))>105)continue;
   points.unshift(start);points.push(...accessPath.slice(0,-1).reverse());
   const plan=buildSmoothGroundPlan(points,speedKt,modelId,true,null,ARRIVAL_VERSION,dynamicsVersion);
   if(plan.entrySpeedKt<29.99)continue;
   const brake=landingBrakePlan(metres(runway.threshold,start),touchdownKt,plan.entrySpeedKt);
   if(!brake)continue;
   // Compare runway occupancy plus actual speed-profile taxi time, not simply the first exit.
   const score=plan.durationMs/1000+brake.seconds;
   const fixedRank=option.rank,corridorRank=path.corridorPreserved===false?-1:0;
   const candidate={score,corridorRank,exitDistance:c.ahead,fixed:option.mode==="full",fixedRank,ground:{version:ARRIVAL_VERSION,modelId,...(dynamicsVersion?{dynamicsVersion}:{}),stand:validateStand(stand),points,speedKt,entrySpeedKt:plan.entrySpeedKt,durationMs:plan.durationMs,taxiRoute:taxiRouteInfo(path,option,options[0],data)}};
   if(arrivalCandidateBetter(candidate,best))best=candidate;
   solvedRank=option.rank;
  }catch{}
  }
 }
 return best?.ground||null;
}
export function chooseGroundArrival(data,profile,airport,aircraft,runway,gateState,eta,routeId=null,traffic=null,allocationKey=null,dynamicsVersion=0,dynamicRouting=false,standEligible=null){
 let remaining=[...(gateState.stands||[])].filter(s=>s.position&&s.accessPath?.length);
 for(let i=0;remaining.length&&i<32;i++){
  const stand=selectStand(profile,airport.id,aircraft.id,eta,remaining,gateState.occupied||[],gateState.reservations||[],[],null,eta,routeId,operatingStandIds(profile,airport.id,"arrival",runway,aircraft.modelId),allocationKey);
  if(!stand)break;
  const path=planGroundArrival(data,profile,airport.id,aircraft.modelId,stand,runway,airport.elevationFt,routeId,traffic,eta,dynamicsVersion,dynamicRouting);
  if(path&&(!standEligible||standEligible(stand,path)))return path;
  remaining=remaining.filter(s=>s.id!==stand.id);
 }
 return {version:1,blocked:true};
}
export function validateGroundArrival(raw,flight){
 if(![1,2,ARRIVAL_VERSION].includes(raw?.version)||!flight.runwayPlan?.arrival||!flight.motionProfile)throw Error("Invalid ground arrival");
 if(raw.blocked===true)return {version:1,blocked:true};
 const stand=validateStand(raw.stand),rw=flight.runwayPlan.arrival;
 if(!stand?.position||!stand.accessPath?.length||raw.modelId!==flight.motionProfile.modelId||!Array.isArray(raw.points)||raw.points.some(p=>!point(p)))throw Error("Invalid mapped arrival");
 const dynamicsVersion=validateTaxiDynamicsVersion(raw.dynamicsVersion,raw.modelId);
 if(dynamicsVersion&&raw.version<3)throw Error("Taxi dynamics incompatible with legacy arrival");
 const plan=buildSmoothGroundPlan(raw.points,raw.speedKt,raw.modelId,true,null,raw.version,dynamicsVersion);
 const start=raw.points[0],d=distance(rw.threshold,start),len=distance(rw.threshold,rw.opposite);
 if(d<=0||d>=len||d+distance(start,rw.opposite)-len>.0001||angle(bearing(rw.threshold,start),bearing(start,raw.points[1]))>.1||metres(raw.points.at(-1),stand.position)>.1||raw.durationMs!==plan.durationMs||Math.abs(raw.entrySpeedKt-plan.entrySpeedKt)>1e-8||!Number.isFinite(raw.entrySpeedKt))throw Error("Arrival geometry, speed or duration mismatch");
 if(raw.version>=3&&!landingBrakePlan(d*1852,casToTas(performanceProfile(raw.modelId).approachIAS,flight.destination?.elevationFt||0),raw.entrySpeedKt))throw Error("Arrival exit outside simulated braking envelope");
 if(flight.gates?.arrival?.id!==stand.id&&flight.gates?.status!=="unavailable")throw Error("Arrival stand mismatch");
 return {version:raw.version,modelId:raw.modelId,...(dynamicsVersion?{dynamicsVersion}:{}),...validateTaxiRouteInfo(raw.taxiRoute),stand,points:raw.points.map(p=>({lat:p.lat,lng:p.lng})),speedKt:raw.speedKt,entrySpeedKt:plan.entrySpeedKt,durationMs:plan.durationMs};
}
const memo=new WeakMap();
export function groundArrivalPosition(f,now){
 const g=f.groundArrival;let p=memo.get(g);
 if(!p){p=buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version,g.dynamicsVersion??0);memo.set(g,p);}
 const elapsed=now-(f.arrival-g.durationMs),pos=elapsed>=g.durationMs?{...g.stand.position,heading:g.stand.heading,phase:"Taxi-in",groundSpeedKt:0}:smoothGroundPosition(p,elapsed),alt=f.destination.elevationFt;
 return {...pos,airborne:false,aglFt:0,runway:f.runwayPlan.arrival.ident,altitudeFt:Number.isFinite(alt)?alt:0,altitudeReference:Number.isFinite(alt)?"MSL":"REL",altitudeEstimated:true,motionSource:"ground"};
}
