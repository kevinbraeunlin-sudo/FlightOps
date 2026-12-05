// Advisory planning only: overlapping predicted taxi windows are not ATC clearance.
export const MAX_EXTRA_TAXI_MS=90000;
export const MAX_EXTRA_TAXI_RATIO=.25;
const validPoint=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
const validEdge=e=>typeof e==="string"&&/^\d{1,16}:\d{1,16}$/.test(e);
const edgeKey=(a,b)=>a<b?a+":"+b:b+":"+a;
export function taxiRouteInfo(path,option){
 return {status:option.rank>0?(path.corridorPreserved===false?"relaxed":"preferred"):"automatic",edges:[...new Set(path.edges.map(e=>edgeKey(e.from,e.to)))]};
}
export function validateTaxiRouteInfo(raw){
 if(raw==null)return {};
 if(!["preferred","relaxed","automatic","traffic-alternative"].includes(raw.status)||!Array.isArray(raw.edges)||raw.edges.length>2000||raw.edges.some(e=>!validEdge(e)))throw Error("Invalid taxi route information");
 const preferredPoints=raw.preferredPoints;
 if(preferredPoints!=null&&(!Array.isArray(preferredPoints)||preferredPoints.length<2||preferredPoints.length>2000||preferredPoints.some(p=>!validPoint(p))))throw Error("Invalid preferred taxi reference");
 return {taxiRoute:{status:raw.status,edges:[...new Set(raw.edges)],...(preferredPoints?{preferredPoints:preferredPoints.map(p=>({lat:p.lat,lng:p.lng}))}:{})}};
}
export function taxiDisplayPoints(g){
 if(!g||g.blocked||!Array.isArray(g.points))return [];
 const reverse=g.departure?.reverse;
 return reverse?.length?[...reverse,...g.points.filter((p,i)=>i!==0||p.lat!==reverse.at(-1).lat||p.lng!==reverse.at(-1).lng)]:g.points;
}
export function predictedTaxiTraffic(flights,airportId,aircraftId){
 const result=[];
 for(const f of flights||[]){
  if(f.aircraftId==null||f.aircraftId===aircraftId)continue;
  for(const [airport,g,start] of [[f.origin,f.groundDeparture,f.departure],[f.destination,f.groundArrival,f.arrival-(f.groundArrival?.durationMs||0)]]){
   if(airport?.id!==airportId||!g?.taxiRoute?.edges?.length||!Number.isFinite(start)||!Number.isFinite(g.durationMs))continue;
   result.push({start,end:start+g.durationMs,edges:g.taxiRoute.edges});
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
 alt.taxiRoute={...alt.taxiRoute,status:"traffic-alternative",...(g.taxiRoute.status==="preferred"||g.taxiRoute.status==="relaxed"?{preferredPoints:taxiDisplayPoints(g)}:{})};
 return alternative;
}
export function selectedTaxiRoute(a){
 const f=a?.motionFlight;if(!f||a.parked)return null;
 const arrival=["Landing","Taxi-in"].includes(a.phase),g=arrival?f.groundArrival:f.groundDeparture;
 if(!arrival&&!["Pushback","Taxi-out","Line-up","Takeoff"].includes(a.phase))return null;
 if(!g||g.blocked)return null;
 const actual=taxiDisplayPoints(g),info=g.taxiRoute;
 const preferred=info?.preferredPoints||(info?.status==="preferred"||info?.status==="relaxed"?actual:[]);
 return {actual,preferred,status:info?.status||"unknown",durationMs:g.durationMs,direction:arrival?"arrival":"departure"};
}
export function taxiOverlay(route){
 const feature=(points,kind)=>({type:"Feature",properties:{kind},geometry:{type:"LineString",coordinates:points.map(p=>[p.lng,p.lat])}});
 return {type:"FeatureCollection",features:route?[...(route.preferred.length>1?[feature(route.preferred,"preferred")]:[]),...(route.actual.length>1?[feature(route.actual,"actual")]:[])]:[]};
}
