import {getAircraft} from "./aircraft.js";
import {distanceNm,validateSchedule,validateSchedules,validateReturnTiming} from "./schedule.js";
import {validateOperationsRoute} from "./operations.js";
import {groupRoutes} from "./routeGroups.js";
// All legs of a city pair are edited together. Existing type lists are additive.
export function bulkTypeOptions(profile,modelId,now){
 const model=getAircraft(modelId),owned=profile.fleet?.some(a=>a.modelId===modelId);
 if(!model?.marketEligible||!owned)return [];
 return groupRoutes(profile.routes||[],profile.homebase?.id).map(group=>{
  const missing=group.legs.filter(r=>!r.modelIds.includes(modelId)),updates=missing.map(r=>({...r,modelIds:[...r.modelIds,modelId]}));
  let problem=null;
  if(missing.length)try{
   if(Number.isFinite(model.rangeNm)&&group.legs.some(r=>distanceNm(r.origin,r.destination)>model.rangeNm))throw Error("Distance exceeds reference range");
   const byId=new Map(group.legs.map(r=>[r.id,r]));
   for(const r of updates)byId.set(r.id,validateOperationsRoute(profile,validateSchedule(r)));
   for(const ret of byId.values())if(ret.returnOfId!=null){
    const outbound=byId.get(ret.returnOfId);
    if(!outbound)throw Error("Linked outbound is outside this route");
    if(ret.enabled)validateReturnTiming(profile,outbound,ret,now);
    else if(outbound.modelIds.length!==ret.modelIds.length||!outbound.modelIds.every(id=>ret.modelIds.includes(id)))throw Error("Linked aircraft type lists differ");
   }
  }catch(e){problem=e instanceof Error?e.message:String(e);}
  return {...group,missing:missing.length,updates,problem,eligible:missing.length>0&&!problem,rangeUnknown:!Number.isFinite(model.rangeNm)};
 });
}
export function addTypeToRoutes(profile,action,now){
 const model=getAircraft(action.modelId);
 if(!model?.marketEligible||!profile.fleet?.some(a=>a.modelId===action.modelId))throw Error("Choose an owned aircraft type");
 const keys=action.routeKeys;
 if(!Array.isArray(keys)||!keys.length||keys.length>1000||new Set(keys).size!==keys.length||keys.some(k=>typeof k!=="string"))throw Error("Select valid routes");
 const options=new Map(bulkTypeOptions(profile,action.modelId,now).map(g=>[g.key,g])),updates=new Map();
 for(const key of keys){
  const g=options.get(key);if(!g)throw Error("Selected route no longer exists");
  if(g.problem)throw Error(g.origin.ident+"–"+g.destination.ident+": "+g.problem);
  for(const route of g.updates)updates.set(route.id,route);
 }
 if(!updates.size)return profile;
 return {...profile,routes:validateSchedules(profile.routes.map(r=>updates.get(r.id)||r))};
}
