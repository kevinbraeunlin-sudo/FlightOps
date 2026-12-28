// Live edits are transactional: preserve actual aircraft state and committed
// duties, replace only later planning rows, then persist one coherent state.
import {appendLifecyclePlan,createLifecycle} from "./progressiveLifecycle.js";
import {planProgressiveRotations} from "./progressiveRotation.js";
import {projectedTrialTails,MAX_TRIAL_RECORDS} from "./rollingAirlineTrial.js";
import {trialEnvironmentSignature} from "./savedAirlineTrial.js";
import {inspectActivationPack} from "./airportActivation.js";
import {allocateInitialStand} from "./gatePlanning.js";
import {deliveryStandState} from "./deliveryParking.js";
import {poeStandAccessShapes,poeStandPairClear} from "./poeStandOccupancy.js";
import {liveShape,liveShapesConflict,liveRunwayIntrusion,runwayBarriers} from "./liveAircraftGround.js";
import {getAircraft} from "./aircraft.js";
import {flightKey} from "./dispatchConstants.js";
const copy=x=>JSON.parse(JSON.stringify(x));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const POE_LIVE_EDITS=["setDirectionFares","purchaseAircraft","purchaseAircraftBatch","purchaseAircraftCart","saveSchedule","saveGuidedWeek","removeSchedule","addTypeToRoutes"];
const operationalRoute=r=>{if(!r)return null;const {departure,days,enabled,configuredAt,modelIds,fares,...rest}=r;return rest;};
export function updatePoeNetwork(runtime,profile,environment,action){
 const {scenario,lifecycle:old}=runtime,at=old.cursor,prior=scenario.profile;
 if(Object.keys(old.groundTows??{}).length)throw Error("Wait for active ground movements before editing fleet or schedules");
 if(profile.dispatch||profile.fleet.length<prior.fleet.length||prior.fleet.some((a,i)=>!same(a,profile.fleet[i])))throw Error("Existing aircraft cannot be replaced during POE operations");
 if(!same(trialEnvironmentSignature(scenario,environment),runtime.environmentSignature))throw Error("Airport geometry changed; keep the checkpoint");
 const scope=new Map(scenario.mappedAirports.map(a=>[a.id,a]));
 for(const a of [...profile.routes.filter(r=>r.enabled).flatMap(r=>[r.origin,r.destination]),...profile.fleet.map(a=>a.location)]){const old=scope.get(a.id);if(old&&(old.lat!==a.lat||old.lng!==a.lng))throw Error("Existing mapped airport identity changed");if(!old)scope.set(a.id,a);}
 const mapped=[...scope.values()];
 if(mapped.length>100)throw Error("POE mapped airport limit reached");
 const priorIds=new Set(scenario.mappedAirports.map(a=>a.id));
 for(const a of mapped)if(!priorIds.has(a.id))inspectActivationPack(a,environment.ground[a.id],environment.runways[a.id]);
 let s=copy(old);
 const oldRoutes=new Map(prior.routes.map(r=>[r.id,r])),newRoutes=new Map(profile.routes.map(r=>[r.id,r])),keep=new Set();
 // Current/started and already-due duties are commitments. No change of
 // operating parameters until they finish; weekday/STD changes affect future only.
 for(const t of s.tails){
  t.duties=t.duties.filter((d,i)=>i<t.nextIndex||flightKey(d)===t.flightKey||d.scheduled<=at);
  for(const d of t.duties)keep.add(flightKey(d));
  if(t.flightKey){
   const r=s.records[t.flightKey],before=oldRoutes.get(r.routeId),after=newRoutes.get(r.routeId);
   if(!same(operationalRoute(before),operationalRoute(after))||!after?.modelIds.includes(t.modelId))throw Error("Flight "+r.number+" already has an assigned duty; operating parameters cannot change until that duty finishes. Adjust future days/times or add another schedule.");
  }
 }
 for(const [key,r] of Object.entries(s.records)){
  if(r.actual.OUT!=null||r.scheduled<=at||keep.has(key)){
   const active=s.tails.some(t=>t.flightKey===key||t.arrivalServiceKey===key);
   if(r.actual.IN!=null||r.aircraftId==null&&!active){
    const original=r.historicalRoute??oldRoutes.get(r.routeId);
    if(original&&!same(original,newRoutes.get(r.routeId)))r.historicalRoute=copy(original);
   }else if(!same(operationalRoute(oldRoutes.get(r.routeId)),operationalRoute(newRoutes.get(r.routeId)))||!newRoutes.get(r.routeId)?.modelIds.includes(s.tails.find(t=>t.id===r.aircraftId)?.modelId))throw Error("Flight "+r.number+" is a committed duty; wait until it finishes");
  }else delete s.records[key];
 }
 const added=profile.fleet.slice(prior.fleet.length),carriers={...scenario.carriers};
 if(added.length){
  const home=profile.homebase,ids=action.deliveryStandIds;
  if(!Array.isArray(ids)||ids.length!==added.length||new Set(ids).size!==ids.length)throw Error("Select a different verified delivery stand for every aircraft");
  if(s.tails.some(t=>{const r=s.records[t.flightKey],g=r?.groundPreview;return t.airportId===home.id&&r?.actual.OUT!=null&&r.actual.IN==null||r?.destinationId===home.id&&g?.landing&&r.actual.IN==null;}))throw Error("Wait until moving aircraft at your homebase have cleared the ground before delivery");
  const verified=inspectActivationPack(home,environment.ground[home.id],environment.runways[home.id]),pool=(environment.stands?.[home.id]||[]).filter(x=>verified.some(v=>v.id===x.id));
  const parked=s.parkedStands??=copy(s.initialStands),occupied=s.tails.flatMap(t=>t.airportId===home.id&&parked[t.id]?[{aircraftId:t.id,airportId:home.id,stand:parked[t.id]}]:[]);
  const reservations=Object.values(s.records).filter(r=>r.arrivalStand?.status==="Reserved"&&r.destinationId===home.id&&r.actual.IN==null).map(r=>({aircraftId:r.aircraftId,airportId:home.id,stand:r.arrivalStand.stand}));
  const barriers=runwayBarriers(environment.ground[home.id],home);
  const localShapes=()=>occupied.map(o=>poeStandAccessShapes(o.stand,profile.fleet.find(a=>a.id===o.aircraftId).modelId,home));
  for(let i=0;i<added.length;i++){
   const a=added[i],stand=pool.find(x=>x.id===ids[i]),model=getAircraft(a.modelId);
   if(!stand||deliveryStandState(stand,model,{occupied,reservations},home.id,true,profile.fleet,[],profile)!=="free")throw Error("Delivery stand is no longer available");
   const entry=allocateInitialStand(profile,a,at,{[home.id]:[stand]},occupied,reservations);
   const shapes=entry&&poeStandAccessShapes(entry.stand,a.modelId,home);
   if(!shapes||!localShapes().every(x=>poeStandPairClear(x,shapes))||liveRunwayIntrusion({...entry.stand.position,heading:entry.stand.heading},a.modelId,home,barriers).length||reservations.some(o=>liveShapesConflict(shapes.access,[liveShape({...o.stand.position,heading:o.stand.heading},profile.fleet.find(x=>x.id===o.aircraftId).modelId,home)])))throw Error("Delivery stand conflicts with existing aircraft or protected geometry");
   occupied.push(entry);parked[a.id]=entry.stand;s.initialStands[a.id]=entry.stand;carriers[a.id]=profile.airlineIcao;
  }
  const created=createLifecycle({...profile,fleet:added},{version:1,from:at,rows:[]},at);
  s.tails.push(...created.tails);
 }
 const nextScenario={...scenario,profile:copy(profile),mappedAirports:mapped,carriers};
 const from=at+1,to=scenario.to;
 if(from<to){
  const previous=Object.values(old.records).filter(r=>r.scheduled>at);
  const plan=planProgressiveRotations(profile,{cursor:at,flights:Object.values(s.records)},from,to,{projectedTails:projectedTrialTails(s),previous,allowProjectedDelay:true,strictHub:true});
  // Previously unassigned past flights are history. Current unassigned
  // entries at the checkpoint are not backdated or falsely operated.
  plan.rows=plan.rows.filter(r=>!s.records[flightKey(r)]);
  if(Object.keys(s.records).length+plan.rows.length>MAX_TRIAL_RECORDS)throw Error("POE record limit reached");
  s=appendLifecyclePlan(s,plan);
 }
 const weather={winds:{...runtime.weather.winds},runwayConditions:{...runtime.weather.runwayConditions}};
 for(const a of mapped)if(!priorIds.has(a.id)){if(environment.winds?.[a.id])weather.winds[a.id]=copy(environment.winds[a.id]);if(environment.runwayConditions?.[a.id]!=null)weather.runwayConditions[a.id]=environment.runwayConditions[a.id];}
 return {...runtime,scenario:nextScenario,lifecycle:s,weather,environmentSignature:trialEnvironmentSignature(nextScenario,environment)};
}
