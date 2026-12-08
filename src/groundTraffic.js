import {expandDirectedEdges,expandUndirectedEdges} from "./standConnectionRepairs.js";
import {directedTaxiEdges,validateDirectedTaxiEdges} from "./dynamicTaxiRouting.js";
import {standLottery} from "./standAssignment.js";
import {programmedSegmentNodes} from "./programmedTaxi.js";
import {airportPreference} from "./airportPreferences.js";
import {operatingTaxiOptions,mergeOperatingTaxiOptions} from "./airportOperatingProfiles.js";
import {taxiPreferenceOptions} from "./taxiRouting.js";
// Advisory planning only: overlapping predicted taxi windows are not ATC clearance.
export const MAX_EXTRA_TAXI_MS=90000;
export const MAX_EXTRA_TAXI_RATIO=.25;
const validPoint=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
const validEdge=e=>typeof e==="string"&&/^\d{1,16}:\d{1,16}$/.test(e);
const edgeKey=(a,b)=>a<b?a+":"+b:b+":"+a;
const validWay=id=>typeof id==="string"&&/^way\/[1-9][0-9]{0,15}$/.test(id);
export function taxiRouteInfo(path,option,baseline=option,data=null){
 const source=option.rank===baseline.rank?option:baseline;
 const preferredWayIds=[...new Set(source.preferredWayIds||source.wayIds||[])].filter(validWay);
 const nodes=programmedSegmentNodes(source===option?(path.effectiveProgrammedSegment||source.programmedSegment):source.programmedSegment),points=nodes.map(id=>data?.graph?.nodes?.[id]);
 const preferredPoints=points.length>1&&points.every(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon))?points.map(p=>({lat:p.lat,lng:p.lon})):null;
 const preferred=preferredWayIds.length>0||nodes.length>1;
 const status=preferred?(option.rank<=0?"fallback":option.rank<baseline.rank||path.corridorPreserved===false?"relaxed":"preferred"):"automatic";
 const directedEdges=directedTaxiEdges(path);
 return {status,edges:[...new Set(path.edges.map(e=>edgeKey(e.from,e.to)))],...(directedEdges.length?{directedEdges}:{}),preferredWayIds,...(preferredPoints?{preferredPoints}:{}),...(source.preferenceName?{preferenceName:source.preferenceName}:{})};
}
export function validateTaxiRouteInfo(raw){
 if(raw==null)return {};
 if(!["preferred","relaxed","automatic","traffic-alternative","fallback"].includes(raw.status)||!Array.isArray(raw.edges)||raw.edges.length>2000||raw.edges.some(e=>!validEdge(e)))throw Error("Invalid taxi route information");
 const preferredPoints=raw.preferredPoints;
 if(preferredPoints!=null&&(!Array.isArray(preferredPoints)||preferredPoints.length<2||preferredPoints.length>2000||preferredPoints.some(p=>!validPoint(p))))throw Error("Invalid preferred taxi reference");
 const ids=raw.preferredWayIds;
 if(ids!=null&&(!Array.isArray(ids)||ids.length>2000||ids.some(id=>!validWay(id))))throw Error("Invalid preferred taxiway IDs");
 if(raw.preferenceName!=null&&(typeof raw.preferenceName!=="string"||raw.preferenceName.length>60))throw Error("Invalid taxi preference name");
 const directedEdges=validateDirectedTaxiEdges(raw.directedEdges,raw.edges);
 return {taxiRoute:{status:raw.status,edges:[...new Set(raw.edges)],...(directedEdges?{directedEdges}:{}),...(preferredPoints?{preferredPoints:preferredPoints.map(p=>({lat:p.lat,lng:p.lng}))}:{}),...(ids!=null?{preferredWayIds:[...new Set(ids)]}:{}),...(raw.preferenceName?{preferenceName:raw.preferenceName}:{})}};
}
export function taxiDisplayPoints(g){
 if(!g||g.blocked||!Array.isArray(g.points))return [];
 const reverse=g.departure?.reverse;
 return reverse?.length?[...reverse,...g.points.filter((p,i)=>i!==0||p.lat!==reverse.at(-1).lat||p.lng!==reverse.at(-1).lng)]:g.points;
}
export function predictedTaxiTraffic(flights,airportId,aircraftId,data=null){
 const result=[];
 for(const f of flights||[]){
  if(f.aircraftId==null||f.aircraftId===aircraftId)continue;
  for(const [airport,g,start,arrival] of [[f.origin,f.groundDeparture,f.departure,false],[f.destination,f.groundArrival,f.arrival-(f.groundArrival?.durationMs||0),true]]){
   if(airport?.id!==airportId||!g?.taxiRoute?.edges?.length||!Number.isFinite(start)||!Number.isFinite(g.durationMs))continue;
   result.push({start,end:start+g.durationMs,edges:expandUndirectedEdges(g.taxiRoute.edges,data),...(data?{ground:g,data,arrival}:{}),...(g.taxiRoute.directedEdges?.length?{directedEdges:expandDirectedEdges(g.taxiRoute.directedEdges,data)}:{})});
  }
 }
 return result;
}
export function congestedEdges(traffic,start,durationMs){
 const end=start+durationMs,edges=new Set();
 for(const t of traffic||[])if(t.start<end&&t.end>start)for(const e of t.edges)edges.add(e);
 return edges;
}
export function directedBlocks(edges){
 return [...edges].flatMap(e=>{const [a,b]=e.split(":");return [a+":"+b,b+":"+a];});
}
export function trafficAlternative(base,traffic,start,solve,unwrap=x=>x){
 const g=unwrap(base);if(!g?.taxiRoute?.edges?.length||!traffic?.length||!Number.isFinite(start))return base;
 const busy=congestedEdges(traffic,start,g.durationMs);
 if(!g.taxiRoute.edges.some(e=>busy.has(e)))return base;
 // Try only one bounded alternate search. It must remain a legal mapped route.
 const alternative=solve(directedBlocks(busy)),alt=unwrap(alternative);
 if(!alt?.taxiRoute?.edges?.length||alt.durationMs>g.durationMs+Math.min(MAX_EXTRA_TAXI_MS,g.durationMs*MAX_EXTRA_TAXI_RATIO))return base;
 const altBusy=congestedEdges(traffic,start,alt.durationMs);
 if(alt.taxiRoute.edges.some(e=>altBusy.has(e)))return base;
 alt.taxiRoute={...alt.taxiRoute,status:"traffic-alternative",preferredWayIds:g.taxiRoute.preferredWayIds||[],...(g.taxiRoute.preferredPoints?{preferredPoints:g.taxiRoute.preferredPoints}:{}),...(g.taxiRoute.preferenceName?{preferenceName:g.taxiRoute.preferenceName}:{})};
 return alternative;
}
// Resolve exact configured feature geometry; do not connect separate selected ways
// or paint any automatically calculated connector as a user selection.
export function preferredTaxiLines(data,ids){
 const selected=new Set(ids||[]);
 return (data?.features||[]).filter(f=>selected.has(f.id)&&["taxiway","taxilane"].includes(f.kind)&&!f.area&&Array.isArray(f.geometry)&&f.geometry.length>1).map(f=>({id:f.id,points:f.geometry.map(p=>({lat:p.lat,lng:p.lon}))}));
}
function currentPreference(profile,data,f,g,direction){
 if(!profile||!data)return null;
 const airport=direction==="arrival"?f.destination:f.origin;
 const runway=f.runwayPlan?.[direction];if(!airport||!runway)return null;
 const standId=direction==="arrival"?g.stand?.id:g.standId,modelId=g.modelId||f.motionProfile?.modelId;
 const runwayFeature=data.features.find(w=>w.kind==="runway"&&!w.area&&String(w.ref||"").toUpperCase().split(/[\s/;,]+/).includes(runway.ident));
 const usedNodes=new Set((g.taxiRoute?.edges||[]).flatMap(e=>e.split(":").map(Number)));
 const runwayNodeId=runwayFeature?.nodeIds?.find(n=>usedNodes.has(n));
 const request={direction,modelId,standId,runwayEnd:runway.ident,runwayId:runwayFeature?.id,runwayNodeId,routeId:f.routeId};
 const options=mergeOperatingTaxiOptions(taxiPreferenceOptions(airportPreference(profile,airport.id).taxiRoutes||[],request),operatingTaxiOptions(profile,airport.id,direction,runway,standId,modelId));
 const option=options.find(o=>o.rank>0&&(o.preferredWayIds||o.wayIds)?.length);
 return option?{ids:option.preferredWayIds||option.wayIds,name:option.preferenceName}:null;
}
export function selectedTaxiRoute(a,profile=null,ground={}){
 const f=a?.motionFlight;if(!f||a.parked)return null;
 const arrival=["Landing","Taxi-in"].includes(a.phase),g=arrival?f.groundArrival:f.groundDeparture;
 if(!arrival&&!["Pushback","Taxi-out","Line-up","Takeoff"].includes(a.phase))return null;
 if(!g||g.blocked)return null;
 const actual=taxiDisplayPoints(g),info=g.taxiRoute,direction=arrival?"arrival":"departure";
 const data=ground[(arrival?f.destination:f.origin)?.id];
 const recorded=Array.isArray(info?.preferredWayIds),current=recorded?null:currentPreference(profile,data,f,g,direction);
 const ids=recorded?info.preferredWayIds:current?.ids||[];
 const preferred=recorded&&info.preferredPoints?.length>1?[{id:"programmed-segment",points:info.preferredPoints}]:preferredTaxiLines(data,ids);
 return {actual,preferred,preferenceName:recorded?info.preferenceName:current?.name,reference:recorded?"recorded":current?"current":"unknown",missingPreferred:Math.max(0,ids.length-preferred.length),status:recorded?info.status:"unknown",durationMs:g.durationMs,direction};
}
export function taxiOverlay(route){
 const feature=(points,kind,id)=>({type:"Feature",properties:{kind,id},geometry:{type:"LineString",coordinates:points.map(p=>[p.lng,p.lat])}});
 return {type:"FeatureCollection",features:route?[...route.preferred.map(line=>feature(line.points,"preferred",line.id)),...(route.actual.length>1?[feature(route.actual,"actual","actual")]:[])]:[]};
}

// Equally preferred, physically validated runway entries; no live clearance.
export function selectDepartureVariant(base,traffic,start,seed){
 if(!base||!Number.isFinite(start)||base.fixedRank<=0||base.corridorRank<0||base.ground?.taxiRoute?.status!=="preferred")return base;
 const g=base.ground,extra=Math.min(MAX_EXTRA_TAXI_MS,g.durationMs*MAX_EXTRA_TAXI_RATIO);
 const candidates=[base,...(base.alternatives||[])].filter(x=>x.fixedRank===base.fixedRank&&x.corridorRank===base.corridorRank&&x.ground?.taxiRoute?.status==="preferred"&&x.ground.durationMs<=g.durationMs+extra);
 const byEntry=new Map();for(const x of candidates){const old=byEntry.get(x.runwayNodeId);if(!old||x.score<old.score)byEntry.set(x.runwayNodeId,x);}
 if(byEntry.size<2)return base;
 const load=x=>{const edges=x.ground.taxiRoute.edges.slice(-3),end=start+x.ground.durationMs;return (traffic||[]).filter(t=>t.start<end&&t.end>start&&t.edges.some(e=>edges.includes(e))).length;};
 return [...byEntry.values()].sort((a,b)=>load(a)-load(b)||standLottery(seed,a.runwayNodeId)-standLottery(seed,b.runwayNodeId)||a.runwayNodeId-b.runwayNodeId)[0];
}
