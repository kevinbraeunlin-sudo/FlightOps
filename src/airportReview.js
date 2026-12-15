// Read-only airport profile inspection and explicit no-traffic POE planning probes.
import {airportPreference,isPreferredStand,gateProfileStands,taxiPreferenceKey} from "./airportPreferences.js";
import {collectionWayIds,operatingRunwaySelection} from "./airportOperatingProfiles.js";
import {programmedVariants,programmedSegmentNodes} from "./programmedTaxi.js";
import {runwayEnds} from "./automaticTaxiPlanner.js";
import {getAircraft} from "./aircraft.js";
import {standTypeCompatibility,initialStandOrientation} from "./gatePlanning.js";
import {rankedRunways,airportRunwaySelection,offset,bearing} from "./runwayPlanning.js";
import {prepareProgressiveGround,finishProgressivePushback} from "./progressiveGround.js";
import {landingPlan} from "./progressiveLanding.js";
import {progressiveExitCandidates,exitPose} from "./progressiveRunwayExit.js";
import {previewTaxiInToStand} from "./progressiveTaxiIn.js";
import {runwayBarriers} from "./liveAircraftGround.js";

export const REVIEW_COLORS={departure:"#38bdf8",arrival:"#e879f9",stands:"#6ee7b7",groups:"#fbbf24",compatibility:"#60a5fa",codes:"#f97316",pushback:"#fb923c",runways:"#facc15",test:"#ffffff"};
export const REVIEW_LAYERS=[["departure","Taxi-out profiles"],["arrival","Taxi-in profiles"],["stands","Preferred stands"],["groups","Gate groups / flight preferences"],["compatibility","Aircraft gate compatibility"],["codes","Manual stand sizes"],["pushback","Stand departure / pushback settings"],["runways","Runway permissions"],["test","Test route"]];
export function reviewEntries(profile,airportId,stands,filters={}){
 const p=airportPreference(profile,airportId),out=[],standIds=stands.map(s=>s.id);
 const add=(id,layer,label,extra={})=>out.push({id,layer,label,color:REVIEW_COLORS[layer],standIds:[],wayIds:[],nodePaths:[],runwayEnds:[],...extra});
 add("preferred","stands","Preferred stands",{standIds:standIds.filter(id=>isPreferredStand(profile,airportId,id,p))});
 for(const g of p.gateProfiles||[])add("group:"+g.name,"groups",g.name,{standIds:g.standIds});
 for(const r of profile?.routes||[])for(const direction of ["departure","arrival"]){
  const ids=gateProfileStands(profile,airportId,r.id,direction);
  if(ids.length)add("flight:"+r.id+":"+direction,"groups",r.flightNumber+" · "+(direction==="arrival"?"Taxi-in":"Taxi-out"),{standIds:ids});
 }
 for(const r of p.aircraftGateRules||[])add("type:"+r.modelId,"compatibility",getAircraft(r.modelId)?.name||r.modelId,{standIds:r.standIds});
 for(const s of p.standCodes||[])add("code:"+s.featureId,"codes","Code "+s.code,{standIds:[s.featureId]});
 for(const s of p.standDepartures||[])add("push:"+s.featureId,"pushback",s.mode+(s.directions?.length?" · "+s.directions.map(d=>d.runwayEnd+" "+d.side).join(", "):""),{standIds:[s.featureId]});
 for(const r of p.operatingRules||[])add("rule:"+r.name,r.direction,r.name+" · "+r.flow+" / "+r.runwayEnd,{flow:r.flow,modelIds:r.modelIds,standIds:r.standIds?.length?r.standIds:[],wayIds:[...new Set([...collectionWayIds(r),...(r.wayIds||[])])],nodePaths:programmedVariants(r).map(programmedSegmentNodes),runwayEnds:[r.runwayEnd]});
 for(const r of p.taxiRoutes||[])add("taxi:"+taxiPreferenceKey(r),r.direction,(r.routeId?"Flight "+r.routeId+" · ":"")+(r.modelId||"All types")+" · "+(r.runwayEnd||"Any runway")+" · "+(r.standId||r.routeMode||"Route"),{modelIds:r.modelId?[r.modelId]:[],standIds:r.standId?[r.standId]:[],wayIds:r.wayIds||[],runwayEnds:r.runwayEnd?[r.runwayEnd]:[]});
 for(const c of p.operatingConfigurations||[])for(const op of ["departure","arrival"]){
  const allowed=c.runways.filter(r=>r[op]&&(!filters.modelId||!r[op+"Excluded"]?.includes(filters.modelId)));
  add("runway:"+c.flow+":"+op,"runways",(c.name||c.flow)+" · "+(op==="departure"?"DEP":"ARR")+" · "+(allowed.map(r=>r.end+(filters.modelId&&r[op+"Preferred"]?.includes(filters.modelId)?" ★":"")).join(", ")||"None"),{flow:c.flow,runwayEnds:allowed.map(r=>r.end)});
 }
 return out.filter(e=>(!filters.flow||!e.flow||e.flow===filters.flow)&&(!filters.modelId||!e.modelIds?.length||e.modelIds.includes(filters.modelId)));
}
export function reviewOverlay(entries,enabled,selected,features,graph,stands){
 const byId=new Map(features.map(f=>[f.id,f])),byStand=new Map(stands.map(s=>[s.id,s])),rows=[];
 const coordinates=ids=>ids.map(id=>graph.nodes[id]).filter(Boolean);
 for(const e of entries){
  if(!enabled.includes(e.layer)||selected&&selected!==e.id)continue;
  const lines=[...new Set(e.wayIds)].map(id=>byId.get(id)?.geometry).filter(p=>p?.length>1);
  for(const path of e.nodePaths){const pts=coordinates(path);if(pts.length===path.length&&pts.length>1)lines.push(pts);}
  if(e.layer==="runways")for(const f of features)if(f.kind==="runway"&&!f.area&&runwayEnds(f).some(end=>e.runwayEnds.includes(end)))lines.push(f.geometry);
  const points=e.standIds.map(id=>{const s=byStand.get(id),p=s?.position??s?.mapPosition;return p?{lat:p.lat,lon:p.lng}:byId.get(id)?.geometry?.[0];}).filter(Boolean);
  rows.push({id:e.id,color:e.color,lines,points});
 }
 return rows;
}
function scopedProfile(profile,airport,flow){
 if(!flow)return {...profile,homebase:airport};
 const p=airportPreference(profile,airport.id),filtered={...p,operatingConfigurations:(p.operatingConfigurations||[]).filter(c=>c.flow===flow),operatingRules:(p.operatingRules||[]).filter(r=>r.flow===flow)};
 if(!filtered.operatingConfigurations.length&&!filtered.operatingRules.length)throw Error("Selected configuration is no longer saved");
 return {...profile,homebase:airport,airportPreferences:[...(profile.airportPreferences||[]).filter(x=>x.airportId!==airport.id),filtered]};
}
export function previewAirportTaxi({profile,airport,stand,modelId,direction,flow,runwayEnd,routeId,stopFraction=.55,runways,at},data){
 if(!data?.graph||!profile||!stand?.position||stand.parkingVersion!==2||!stand.accessPath?.length)throw Error("Choose a verified mapped stand");
 if(!getAircraft(modelId))throw Error("Choose an aircraft model");
 if(!["arrival","departure"].includes(direction))throw Error("Choose taxi direction");
 const compatibility=standTypeCompatibility(profile,airport.id,modelId,stand);
 if(!compatibility.ok)throw Error("Stand incompatible: "+compatibility.reason);
 const scoped=scopedProfile(profile,airport,flow);
 const saved=profile.routes?.find(r=>r.id===routeId&&(direction==="departure"?r.origin.id:r.destination.id)===airport.id);
 if(routeId!=null&&!saved)throw Error("Flight is not scoped to this airport and direction");
 if(saved?.modelIds?.length&&!saved.modelIds.includes(modelId))throw Error("Aircraft type is not permitted for this flight");
 const heading=Number(runwayEnd.slice(0,2))*10;
 const route=saved||{id:null,origin:airport,destination:offset(airport,heading,100)};
 const environment={wall:at,runways:{[airport.id]:runways},winds:{}};
 // Select the real stored flow, without pretending a test is current weather.
 const ranked=rankedRunways(runways,null,heading,{airport,operation:direction,modelId});
 const selection=operatingRunwaySelection(scoped,airport.id,direction,ranked,null,heading,ranked,modelId,flow||null);
 const runway=selection.runways.find(r=>r.ident===runwayEnd);
 if(!runway)throw Error("Runway not permitted for the chosen configuration / aircraft");
 const catalog=runways.map(r=>({...r,le:r.le===runwayEnd?r.le:null,he:r.he===runwayEnd?r.he:null}));
 const ctx={profile:scoped,data,environmentAt:()=>({...environment,runways:{[airport.id]:catalog}})};
 if(direction==="departure"){
  const start=prepareProgressiveGround(ctx,route,modelId,initialStandOrientation(scoped,airport.id,stand),at);
  if(start.stage==="Blocked")throw Error(start.reason);
  const done=start.stage==="Pushback"?finishProgressivePushback(ctx,route,modelId,start,start.endsAt):start;
  if(!done.taxi)throw Error(done.reason||"No verified taxi-out route");
  return {runwayEnd:done.runwayEnd,flow:runway.operatingFlow??selection.flow,standId:stand.id,points:done.taxi.points,pushback:start.reverse||[],exit:[],distanceM:done.taxi.distanceM,info:done.taxi.route,scenario:"Unoccupied stand and taxiways · automatic time-aware routing where no preference is selected · verified pushback/release planning"};
 }
 const barriers=runwayBarriers(data,airport),plan=landingPlan({runway,fieldFt:airport.elevationFt??0,destinationId:airport.id},modelId,airport,barriers);
 if(!plan)throw Error("No verified runway landing geometry for this aircraft");
 if(!Number.isFinite(stopFraction)||stopFraction<.1||stopFraction>.9)throw Error("Invalid test stopping position");
 const pose={...offset(plan.threshold,plan.heading,plan.lengthM*stopFraction/1852),heading:plan.heading,groundSpeedKt:0,airborne:false};
 const exits=progressiveExitCandidates(data,airport,barriers,{stage:"Awaiting runway exit",plan,modelId},pose);
 for(const e of exits.slice(0,12)){
  const release=exitPose(e,e.durationMs,plan.fieldFt);
  const taxi=previewTaxiInToStand(ctx,modelId,stand,{landing:{plan,exit:e,routeId:saved?.id??null},pose:release},barriers);
  if(taxi)return {runwayEnd,flow:runway.operatingFlow??selection.flow,standId:stand.id,points:taxi.points,pushback:[],exit:e.points,distanceM:taxi.path.length,info:taxi.route,exitRef:e.exitRef??String(e.node),scenario:"Stopped test aircraft at "+Math.round(stopFraction*100)+"% of runway · no traffic; first feasible exit"};
 }
 throw Error("No verified forward exit and taxi-in path from this test stopping position");
}
