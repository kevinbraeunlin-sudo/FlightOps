// Explicit, isolated X-Plane-to-POE departure handoff. Not a production pack,
// not another movement controller, and never an authorization to enter a runway.
import {buildXpBaselineMovement} from "./xplaneBaselineMovement.js";
import {xpContourSurface} from "./xplaneFleetContourAudit.js";
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from "./liveAircraftGround.js";
import {distance} from "./runwayPlanning.js";
import {taxiRouteInfo} from "./groundTraffic.js";

const metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((a-b+540)%360-180);
const point=c=>({lat:c[1],lng:c[0]});
const coord=n=>({lat:n.lat,lng:n.lon});
const samePose=(a,b)=>a&&b&&metres(a,b)<=.1&&turn(a.heading,b.heading)<=5;
const blocked=(stand,reason)=>({stage:"Blocked",stand,reason});
const isStaging=data=>data?.source==="x-plane-apt.dat"&&data.eligibleForProduction===false;

function pavementClear(path,limit,surface){
 // Recheck the native smoothed path, not only the original preview samples.
 for(let s=0;s<limit;s+=1){
  const p=livePose(path,s);
  if(!surface.paved(surface.xy([p.lng,p.lat])))return false;
 }
 const p=livePose(path,limit);
 return surface.paved(surface.xy([p.lng,p.lat]));
}

export function stageXpPoeDeparture(data,source,preview,{standId=null,runwayEnd="05R"}={}){
 if(!isStaging(data))throw Error("Explicit X-Plane staging pack required");
 const airport={id:data.airportId,icao:data.code,lat:data.lat,lng:data.lng};
 const surface=xpContourSurface(preview,airport),barriers=runwayBarriers(data,airport);
 const failures=[];
 const choices=standId?[standId]:[...new Set((data.xpStandAccess||[]).map(a=>a.standId))];
 for(const id of choices){
  const candidate=buildXpBaselineMovement(data,source,preview,{standId:id,runwayEnd});
  if(candidate.status!=="baseline-paths-ready"){failures.push({standId:id,reason:"No connected baseline path"});continue;}
  try{
   const {modelId,departure}=candidate,raw=source.stands[Number(id.split("/")[1])];
   const reverse=departure.pushback.map(p=>point(p.coordinates)),local=departure.taxiOut.map(p=>point(p.coordinates)),network=departure.network.path;
   const nodePoints=network.nodes.map(n=>coord(data.graph.nodes[n]));
   if(metres(local.at(-1),nodePoints[0])>.1)throw Error("Local-to-network join mismatch");
   const points=[...local,...nodePoints.slice(1)];
   const stand={id,label:raw.name,position:point(raw.coordinates),heading:raw.headingTrue};
   const push=liveGroundPath(reverse,modelId,22.5,true),taxi=liveGroundPath(points,modelId,22.5);
   const pushLimit=liveRunwayLimit(push,barriers,airport,null,0,true),taxiLimit=liveRunwayLimit(taxi,barriers,airport,runwayEnd);
   if(!samePose(livePose(push,0),{...stand.position,heading:stand.heading}))throw Error("Native pushback does not match parked pose");
   if(!samePose(livePose(push,push.length),livePose(taxi,0)))throw Error("Native taxi does not match actual pushback release");
   if(pushLimit.kind!=="pushback complete"||pushLimit.distance!==push.length)throw Error("Pushback runway protection: "+pushLimit.kind);
   if(taxiLimit.kind!=="holding point"||taxiLimit.distance<.1)throw Error("Taxi runway protection: "+taxiLimit.kind);
   if(!pavementClear(push,push.length,surface)||!pavementClear(taxi,taxiLimit.distance,surface))throw Error("Native centerline off mapped pavement before hold");
   return {status:"ready",airportId:data.airportId,code:data.code,fetchedAt:data.fetchedAt,modelId,stand,runwayEnd,reverse,taxi:{points,speedKt:22.5,runwayEnd,runwayNodeId:departure.network.runwayNodeId,distanceM:taxi.length,route:taxiRouteInfo(network,{rank:0,wayIds:[]},undefined,data)},failures,operational:false,productionReady:false};
  }catch(e){failures.push({standId:id,reason:String(e?.message||e)});}
 }
 return {status:"blocked",airportId:data.airportId,runwayEnd,failures,operational:false,productionReady:false};
}

function admission(ctx,route,modelId,stand,runways){
 const d=ctx.data,p=ctx.xpStagingDeparture;
 // The isolated ground exercise stops at hold-short; do not activate it in
 // production, ordinary POE or a Tower-enabled session. Fail closed.
 return isStaging(d)&&ctx.towerEnabled===false&&p?.status==="ready"&&p.productionReady===false&&p.operational===false&&p.airportId===d.airportId&&p.code===d.code&&p.fetchedAt===d.fetchedAt&&route.origin.id===d.airportId&&modelId===p.modelId&&stand?.id===p.stand.id&&samePose({...stand.position,heading:stand.heading},{...p.stand.position,heading:p.stand.heading})&&runways.some(r=>r.ident===p.runwayEnd)?p:null;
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
