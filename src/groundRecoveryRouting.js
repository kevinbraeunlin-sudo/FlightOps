import {forwardRecoveryAnchor,planProgressiveRecovery} from "./progressiveGround.js";
import {liveGroundPath,livePose,liveShape,liveSweep,liveRunwayLimit,recoveryCorridorClear} from "./liveAircraftGround.js";
import {footprintsOverlap} from "./aircraftFootprints.js";
import {distance} from "./runwayPlanning.js";
import {planTaxiInRecovery} from "./progressiveTaxiIn.js";
const EPS=1e-6,turn=(a,b)=>Math.abs((a-b+540)%360-180);
// Identify blocked directed edges of the original mapped route using the
// existing physical footprint sweep. No graph edits or guessed connectors.
export function recoveryBlockedEdges(data,edgeIds,vehicle,peers,origin){
 const shapes=peers.map(v=>liveShape(v.pose,v.modelId,origin,v.towAttached===true)),out=[];
 for(const id of edgeIds||[]){
  const [a,b]=id.split(":").map(Number),x=data.graph.nodes[a],y=data.graph.nodes[b];
  if(!x||!y)continue;
  try{
   const path=liveGroundPath([{lat:x.lat,lng:x.lon},{lat:y.lat,lng:y.lon}],vehicle.modelId,22.5);
   if(liveSweep(path,0,path.length,origin,false,vehicle.towAttached===true).some(s=>shapes.some(t=>footprintsOverlap(s,t))))out.push(id);
  }catch{} // unusable geometry cannot establish a recovery edge
 }
 return [...new Set(out)].sort();
}
export function tryGroundRecoveryRoute(ctx,route,t,g,vehicle,vehicles,cycle,barriers,at){
 if(g.stage!=="Taxi-out"&&g.stage!=="Taxi route ready"||g.motion?.v>EPS||vehicle.path?.reverse||vehicle.towAttached||g.crossing||g.crossingContact?.controller==="Tower"||!g.taxi?.route?.directedEdges?.length)return null;
 const origin=ctx.profile.homebase,peers=vehicles.filter(v=>v.id!==t.id&&cycle.includes(v.id));
 if(!peers.length||peers.some(v=>v.v>EPS))return null;
 const anchor=forwardRecoveryAnchor(ctx.data,g.taxi.route.directedEdges,g.pose);
 if(!anchor)return null;
 const blocked=recoveryBlockedEdges(ctx.data,g.taxi.route.directedEdges,vehicle,peers,origin);
 if(!blocked.length)return null;
 try{
  const taxi=planProgressiveRecovery(ctx,route,t.modelId,g,at,anchor,blocked);
  if(!taxi)return null;
  if(g.taxi.maxTaxiSpeedKt!=null)taxi.maxTaxiSpeedKt=g.taxi.maxTaxiSpeedKt;
  const path=liveGroundPath(taxi.points,t.modelId,taxi.speedKt,false,false,taxi.maxTaxiSpeedKt??null),start=livePose(path,0);
  // The actual pose is authoritative. Never reorient a stopped aircraft.
  if(distance(start,g.pose)*1852>.001||turn(start.heading,g.pose.heading)>.1)return null;
  const limit=liveRunwayLimit(path,barriers,origin,taxi.runwayEnd);
  if(limit.kind!=="holding point"||limit.distance<10)return null;
  const escape={...vehicle,path,s:0,v:0,end:limit.distance};
  // Ensure the prefix and immediate forward escape remain unobstructed;
  // verify that the whole protected route can pass the stopped cycle peers.
  const extent=Math.min(limit.distance,Math.max(100,anchor.prefixDistanceM??0));
  if(!recoveryCorridorClear(escape,vehicles,origin,extent)||
     !recoveryCorridorClear(escape,peers,origin,limit.distance))return null;
  return {taxi,path,motion:{s:0,v:0,end:limit.distance,kind:limit.kind,complete:false}};
 }catch{return null;}
}

export function tryArrivalRecoveryRoute(ctx,t,g,vehicle,vehicles,cycle,barriers){
 if(g.stage!=="Taxi-in"||g.motion?.v>EPS||!g.taxiIn?.route?.directedEdges?.length)return null;
 const origin=ctx.profile.homebase,peers=vehicles.filter(v=>v.id!==t.id&&cycle.includes(v.id));if(!peers.length||peers.some(v=>v.v>EPS))return null;
 const blocked=recoveryBlockedEdges(ctx.data,g.taxiIn.route.directedEdges,vehicle,peers,origin);
 try{const next=planTaxiInRecovery(ctx,t,g,barriers,blocked);if(!next)return null;
 const {path,limit,...taxiIn}=next,escape={...vehicle,path,s:0,v:0,end:limit.distance};
 if(!recoveryCorridorClear(escape,vehicles,origin,Math.min(limit.distance,100))||!recoveryCorridorClear(escape,peers,origin,limit.distance))return null;
 return {taxiIn,path,motion:{s:0,v:0,end:limit.distance,kind:limit.kind,complete:false}};
 }catch{return null;}
}
