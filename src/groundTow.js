// Ground Movements phase 1: isolated, read-only route preparation and shared
// ground-controller adapter. No dispatcher or persistent state mutation.
import {getAircraft} from "./aircraft.js";
import {standCapacitySuitable,standTypeCompatibility,configuredStandCapacity} from "./gatePlanning.js";
import {adjacentStandConflict} from "./standConflicts.js";
import {munichD3Access,munichD5TowAccess,isMunichD5TowStand} from "./standLeadIn.js";
import {mappedPushback} from "./standDeparture.js";
import {computeStandTransferRoutes} from "./taxiRouting.js";
import {bearing,distance,interpolate} from "./runwayPlanning.js";
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from "./liveAircraftGround.js";
export const TOW_VERSION=1,TOW_MAX_KT=15,TOW_PARKING_KT=5;
export const TUG_COUPLING_MS=60000,TUG_UNCOUPLING_MS=60000;
export const towMovingStage=path=>path.reverse?"Pushback":"Under tow";
export const towServiceActive=stage=>stage==="Coupling tug"||stage==="Disconnecting tug";
// Map a committed tow job to the existing shared ground controller. The caller
// explicitly supplies its existing parked-clearance policy and service state.
export function towGroundVehicle(job,{moving=!towServiceActive(job.stage),parkedClearance=false}={}){
 const path=job.plan.paths[job.leg];
 return {id:job.aircraftId,modelId:job.plan.modelId,pose:job.pose,towAttached:true,priority:job.requestedAt,...(parkedClearance?{towParkedClearance:true}:{}),...(moving?{path,s:job.s,v:job.v,end:path.length,crossingYields:job.crossingYields??[]}:{})};
}
// Pure leg progression. No gate release, tug allocation, or clock mutation.
// Adapters validate the controller result before applying this transition.
export function towLegProgress(plan,leg,result){
 if(!result.complete)return {leg,stage:result.blocker!=null&&result.v<.01?"Holding":towMovingStage(result.path),s:result.s,v:result.v,pose:result.pose,blocker:result.blocker??null,crossingYields:result.crossingYields??[]};
 const next=plan.paths[leg+1];
 if(next)return {leg:leg+1,stage:"Under tow",s:0,v:0,pose:livePose(next,0),blocker:null,crossingYields:[]};
 return {leg,stage:"Complete",s:result.s,v:result.v,pose:result.pose,blocker:null,crossingYields:[]};
}
const KT=.514444,metres=(a,b)=>distance(a,b)*1852,turn=(a,b)=>Math.abs((b-a+540)%360-180);
const validPoint=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
const near=(a,b)=>validPoint(a)&&validPoint(b)&&metres(a,b)<.2;
const coord=n=>n&&({lat:n.lat,lng:n.lon});
function access(data,s,arrival=false){
 const path=arrival&&s.driveThrough?s.arrivalAccessPath:s.accessPath,node=arrival&&s.driveThrough?s.arrivalNodeId:s.nodeId;
 if(!data.features.some(f=>f.id===s.id&&f.kind==="parking_position")||!Array.isArray(path)||path.length<2||!near(path[0],s.position)||!near(path.at(-1),coord(data.graph.nodes[node])))return null;
 return {path,node};
}
function towPath(points,modelId,reverse=false){
 const path=liveGroundPath(points,modelId,22.5,reverse,true),cap=reverse?4:TOW_MAX_KT;
 // New paths only: leave every existing taxi primitive and calibration intact.
 return {...path,kin:{...path.kin,straightKt:cap},parts:path.parts.map((r,i)=>({...r,p:{...r.p,cap:Math.min(r.p.cap,cap*KT,(!reverse&&r.p.control?10:cap)*KT,(!reverse&&i===path.parts.length-1?TOW_PARKING_KT:cap)*KT)}}))};
}
function matchesPose(path,at,stand){
 const p=livePose(path,at);return near(p,stand.position)&&turn(p.heading,stand.heading)<2;
}
// A saved type-specific gate allowlist supplies an explicit simulation
// approval for unknown capacity only. Known incompatible capacity remains a
// hard limit, and approval never substitutes for mapped geometry.
export function configuredTowCapacity(profile,airportId,modelId,standId){
 return configuredStandCapacity(profile,airportId,modelId,standId);
}
export function towStandCompatible(profile,airportId,modelId,stand){
 return standTypeCompatibility(profile,airportId,modelId,stand).ok;
}
export function planTowRoute(data,modelId,source,target,origin,allowUnknown=false){
 return planTowRoutes(data,modelId,source,target,origin,allowUnknown)[0]??null;
}
// Preserve previous first choice, expose alternate verified paths for an
// occupancy-aware caller. Checkpoint replay selects the exact accepted path.
export function planTowRoutes(data,modelId,source,target,origin,allowUnknown=false){
 if(!data?.graph?.nodes||!source?.position||!target?.position||!validPoint(origin))return [];
 const original=planTowRouteCore(data,modelId,source,target,origin,allowUnknown);
 const a=munichD5TowAccess(data,source),b=munichD5TowAccess(data,target);
 const repaired=a!==source||b!==target?planTowRouteCore(data,modelId,a,b,origin,allowUnknown):[];
 const fallback=d5ReversePastTarget(data,modelId,a,b,origin,allowUnknown);
 const seen=new Set(),out=[];
 for(const plan of [...original,...repaired,...(fallback?[fallback]:[])]){
  const key=JSON.stringify(plan.paths);if(!seen.has(key)){seen.add(key);out.push(plan);}
 }
 return out;
}
// Ground packages are immutable snapshots in the simulation worker. Reuse
// verified plans only for the same package object AND exact saved content.
// A new package, changed authorization, origin or path must be revalidated.
const verifiedTowPlans=new WeakMap();
export function revalidateTowPlan(data,plan,origin,allowUnknown=false){
 if(!data?.graph||!plan||!validPoint(origin))return null;
 let cache=verifiedTowPlans.get(data);
 if(!cache){cache=new Map();verifiedTowPlans.set(data,cache);}
 const key=JSON.stringify([plan.modelId,plan.source,plan.target,origin.lat,origin.lng,allowUnknown,plan.paths]);
 if(cache.has(key))return cache.get(key);
 const geometry=JSON.stringify(plan.paths);
 const result=planTowRoutes(data,plan.modelId,plan.source,plan.target,origin,allowUnknown).find(p=>JSON.stringify(p.paths)===geometry)??null;
 if(cache.size>=32)cache.delete(cache.keys().next().value);
 cache.set(key,result);return result;
}
// D5 is a dead-end apron lane; a southbound transfer may need to
// reverse beyond the destination before driving forward into its spur.
function d5ReversePastTarget(data,modelId,source,target,origin,allowUnknown){
 if(!isMunichD5TowStand(data,source)||!isMunichD5TowStand(data,target)||source.id===target.id)return null;
 const model=getAircraft(modelId),a=access(data,source),b=access(data,target,true);
 if(!a||!b||!model||!standCapacitySuitable(target,model,allowUnknown))return null;
 const trunk=data.features.find(f=>f.id==="way/43855473"&&f.kind==="taxiway"&&f.ref==="D5"&&!f.area);
 if(!trunk?.nodeIds?.length)return null;
 const ids=trunk.nodeIds,g=data.graph,from=ids.indexOf(a.node),to=ids.indexOf(b.node);
 // The listed D5 way runs north to south. Verify every segment used.
 if(from<0||to<=from)return null;
 const barriers=runwayBarriers(data,origin);if(!barriers.length)return null;
 const at=n=>coord(g.nodes[n]),runwayNodes=new Set(data.features.filter(f=>f.kind==="runway").flatMap(f=>f.nodeIds||[]));
 const legal=(x,y)=>!runwayNodes.has(x)&&!runwayNodes.has(y)&&g.edges.some(e=>e.wayId===trunk.id&&["taxiway","taxilane"].includes(e.kind)&&["","no","0","false"].includes(String(e.oneway||"").toLowerCase())&&(e.from===x&&e.to===y||e.from===y&&e.to===x));
 const prefix=[...a.path];
 for(let k=from;k<to;k++){if(!legal(ids[k],ids[k+1]))return null;prefix.push(at(ids[k+1]));}
 for(const alignment of [45,25,15]){
  const branch=[at(ids[to])];let left=alignment;
  for(let k=to;k<ids.length-1;k++){
   if(!legal(ids[k],ids[k+1]))break;
   const x=at(ids[k]),y=at(ids[k+1]),m=metres(x,y);
   if(m<.05)break;
   if(m<left){branch.push(y);left-=m;continue;}
   branch.push(interpolate(x,y,left/m));
   try{
    const reverse=towPath([...prefix,...branch.slice(1)],modelId,true);
    const forward=towPath([...branch].reverse().concat(b.path.slice(0,-1).reverse()),modelId);
    if(!matchesPose(reverse,0,source)||!matchesPose(forward,forward.length,target))break;
    const r=livePose(reverse,reverse.length),q=livePose(forward,0);
    if(!near(r,q)||turn(r.heading,q.heading)>2)break;
    const paths=[reverse,forward];if(paths.some(p=>liveRunwayLimit(p,barriers,origin,null,0,true).distance<p.length-1e-6))break;
    return {version:TOW_VERSION,modelId,source,target,paths,distanceM:paths.reduce((sum,p)=>sum+p.length,0),maxSpeedKt:TOW_MAX_KT};
   }catch{break;}
  }
 }
 return null;
}
function planTowRouteCore(data,modelId,source,target,origin,allowUnknown){
 if(!data?.graph?.nodes||!Array.isArray(data.features)||!validPoint(origin)||!source?.position||!target?.position||source.id===target.id)return [];
 const model=getAircraft(modelId);
 if(!Number.isFinite(model?.lengthM)||!Number.isFinite(model?.wingspanM)||!standCapacitySuitable(target,model,allowUnknown))return [];
 source=munichD3Access(data,source);target=munichD3Access(data,target);
 const a=access(data,source),b=access(data,target,true);
 if(!a||!b||a.node===b.node)return [];
 const nodes=data.graph.nodes,at=n=>coord(nodes[n]),barriers=runwayBarriers(data,origin);
 // Without mapped runway protection do not authorize a path.
 if(!barriers.length)return [];
 const canTurn=(prev,cur,next)=>turn(bearing(at(prev),at(cur)),bearing(at(cur),next==null?b.path.at(-2):at(next)))<=135;
 const options=computeStandTransferRoutes(data,a.node,b.node,canTurn,modelId);
 const plans=[];
 for(const route of options){
  try{
   const aligned=turn(source.heading,bearing(a.path[0],a.path[1]))<2;
   let reverse=null,forward;
   if(aligned&&!source.requiresPushback){
    forward=[...a.path,...route.nodes.slice(1).map(at)];
   }else{
    // Do not guess a 180° pivot or reverse over a one-way segment.
    const push=mappedPushback(data,source,route.nodes,null,{directions:[],towGeometry:true},modelId);
    if(!push)continue;
    reverse=towPath(push.reverse,modelId,true);forward=push.forward;
   }
   forward=towPath([...forward,...b.path.slice(0,-1).reverse()],modelId);
   if(!matchesPose(reverse||forward,0,source)||!matchesPose(forward,forward.length,target))continue;
   if(reverse){const end=livePose(reverse,reverse.length),start=livePose(forward,0);if(!near(end,start)||turn(end.heading,start.heading)>2)continue;}
   const paths=reverse?[reverse,forward]:[forward];
   if(paths.some(p=>liveRunwayLimit(p,barriers,origin,null,0,true).distance<p.length-1e-6))continue;
   plans.push({version:TOW_VERSION,modelId,source,target,paths,distanceM:paths.reduce((sum,p)=>sum+p.length,0),maxSpeedKt:TOW_MAX_KT});
  }catch{/* Reject unsupported geometry; never teleport or invent a link. */}
 }
 return plans.sort((a,b)=>a.distanceM-b.distanceM);
}
// Caller supplies authoritative current fleet, occupancy and stand catalogue.
// A successful preview is not a reservation or clearance.
export function prepareGroundTow({data,airportId,profile,aircraftId,targetStandId,stands,gateState,origin,checkRoute=null}){
 const fail=reason=>({status:"Unavailable",reason});
 const aircraft=profile?.fleet?.find(a=>a.id===aircraftId),model=getAircraft(aircraft?.modelId);
 const source=gateState?.occupied?.find(o=>o.airportId===airportId&&o.aircraftId===aircraftId)?.stand;
 const target=stands?.find(s=>s.id===targetStandId);
 if(!aircraft||!source)return fail("Aircraft is not parked at this airport");
 if(!target)return fail("Destination stand not found in current airport catalogue");
 if(target.id===source.id)return fail("Aircraft is already at this stand");
 const context=" ["+(aircraft.registration??model?.name??aircraft.modelId)+" · "+source.label+" → "+target.label+"]";
 const compatibility=standTypeCompatibility(profile,airportId,aircraft.modelId,target);
 if(!compatibility.ok){
  if(compatibility.reason==="not configured")return fail("Destination stand is not allowed in Aircraft & gates for this aircraft type"+context);
  if(compatibility.reason==="capacity too small")return fail("Destination stand capacity is too small for "+model.name+" ("+[target.standCode?"Code "+target.standCode:null,target.maxWingspanM!=null?target.maxWingspanM+" m limit":null].filter(Boolean).join(" · ")+"; aircraft "+model.wingspanM+" m)"+context);
  if(compatibility.reason==="missing")return fail("Missing aircraft dimensions"+context);
  return fail("Destination stand capacity is unverified. Select it in Aircraft & gates for this type, or set a suitable stand code."+context);
 }
 if(source.parkingVersion===2&&!source.accessPath?.length||target.parkingVersion===2&&!target.accessPath?.length)return fail("Verified mapped parking lead-in missing"+context);
 const modelFor=o=>getAircraft(profile.fleet.find(a=>a.id===o.aircraftId)?.modelId);
 const entries=[...(gateState.occupied||[]),...(gateState.reservations||[])];
 const conflict=adjacentStandConflict(target,model,entries,airportId,modelFor,o=>o.aircraftId===aircraftId&&o.stand.id===source.id);
 if(conflict)return fail("Destination stand is occupied, reserved or conflicts with adjacent aircraft "+(profile.fleet.find(a=>a.id===conflict.aircraftId)?.registration??conflict.aircraftId)+" at "+conflict.stand.label+context);
 const plans=planTowRoutes(data,aircraft.modelId,source,target,origin,configuredTowCapacity(profile,airportId,aircraft.modelId,target.id));
 if(!plans.length)return fail("No verified runway-free towing path"+context);
 const failures=[];
 for(const plan of plans.slice(0,8)){
  const rejected=checkRoute?.(plan);
  if(rejected){failures.push(rejected);continue;}
  return {status:"Planned",airportId,aircraftId,plan,reservationIntent:{airportId,aircraftId,stand:target}};
 }
 return fail("Tow route blocked: "+[...new Set(failures)].join("; ")+" ("+failures.length+" candidate paths checked)"+context);
}
// A future lifecycle owner must reserve the destination and exclude the tail
// from dispatch first. Insert this vehicle into the SAME stepLiveGround
// call as other ground traffic, not a second independent movement engine.
export function beginGroundTow(preview,priority=0){
 if(preview?.status!=="Planned"||preview.plan?.version!==TOW_VERSION)throw Error("Invalid tow preview");
 const {plan,aircraftId,airportId}=preview,path=plan.paths[0];
 return {version:TOW_VERSION,airportId,aircraftId,plan,leg:0,stage:towMovingStage(path),vehicle:{id:aircraftId,modelId:plan.modelId,towAttached:true,path,s:0,v:0,end:path.length,pose:livePose(path,0),priority}};
}
export function advanceGroundTow(tow,result){
 if(tow.stage==="Complete")return tow;
 if(!result||result.id!==tow.aircraftId||result.path!==tow.vehicle.path||result.s<tow.vehicle.s||result.s>result.end+1e-6||result.v<0||result.v>TOW_MAX_KT*KT+1e-6)throw Error("Invalid shared ground-controller result");
 if(result.complete&&(result.v>1e-6||Math.abs(result.s-result.end)>1e-6))throw Error("Tow leg has not stopped");
 const next=towLegProgress(tow.plan,tow.leg,result);
 if(next.leg===tow.leg)return {...tow,vehicle:result,stage:next.stage};
 const path=tow.plan.paths[next.leg];
 return {...tow,leg:next.leg,stage:next.stage,vehicle:{id:result.id,modelId:result.modelId,towAttached:true,path,s:next.s,v:next.v,end:path.length,pose:next.pose,priority:result.priority}};
}
