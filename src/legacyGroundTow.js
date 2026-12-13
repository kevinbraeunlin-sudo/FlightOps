// Legacy checkpoint adapter. Reuses the authoritative shared ground movement
// primitives; no instant stand assignment. Legacy flights remain committed
// trajectories; spatially independent movements may coexist.
import {committedTowConflict,towDestinationConflict} from "./legacyTowTraffic.js";
import {prepareGroundTow,revalidateTowPlan,beginGroundTow,advanceGroundTow,configuredTowCapacity} from "./groundTow.js";
import {livePose,stepLiveGround,parkedTowObstruction} from "./liveAircraftGround.js";
import {validateStand} from "./gatePlanning.js";
import {getAircraft} from "./aircraft.js";
import {gameTugForAircraft} from "./groundVehicles.js";
import {towTugHeading,towEngagement} from "./towTugPose.js";
import {towMotionSnapshot} from "./towMapMotion.js";
const copy=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const legacyTowJobs=d=>Object.values(d?.groundTows??{});
export const legacyTowAirportLocked=(jobs,id)=>Object.values(jobs??{}).some(j=>j.airportId===id);
const tugClass=modelId=>gameTugForAircraft(getAircraft(modelId))?.id;
export const legacyTugAvailable=(jobs,airportId,modelId)=>!!tugClass(modelId)&&!Object.values(jobs??{}).some(j=>j.airportId===airportId&&tugClass(j.plan.modelId)===tugClass(modelId));
export function legacyTowReservations(d){return legacyTowJobs(d).map(j=>({aircraftId:j.aircraftId,airportId:j.airportId,stand:j.plan.target,tow:true}));}
function committedTraffic(d){return [...new Map([...d.flights,...d.tails.map(t=>t.last).filter(Boolean)].map(f=>[f.routeId+":"+f.scheduled,f])).values()];}
function parkedObstacles(profile,gateState,airportId,aircraftId,jobs={}){return (gateState?.occupied??[]).filter(o=>o.airportId===airportId&&o.aircraftId!==aircraftId&&!jobs[o.aircraftId]&&o.stand.position).flatMap(o=>{const a=profile.fleet.find(x=>x.id===o.aircraftId);return a?[{id:a.id,modelId:a.modelId,parked:true,pose:{...o.stand.position,heading:o.stand.heading}}]:[];});}
function vehicle(j){const path=j.plan.paths[j.leg];return {id:j.aircraftId,modelId:j.plan.modelId,towParkedClearance:true,towAttached:true,path,s:j.s,v:j.v,end:path.length,pose:j.pose,priority:j.requestedAt,crossingYields:j.crossingYields??[]};}
function moveResult(j,v,result){
 const next=advanceGroundTow({...j,vehicle:v},result);
 const {vehicle:out,...rest}=next;
 return {...rest,s:out.s,v:out.v,pose:out.pose,crossingYields:next.leg===j.leg&&next.stage!=="Complete"?result.crossingYields??[]:[]};
}
function checkParkedRoute(plan,aircraftId,airportId,at,obstacles,origin,profile,state){
 // Stationary obstacles do not require thousands of simulated seconds.
 // Test the same swept aircraft protection envelopes along the whole route.
 const blocker=parkedTowObstruction(plan.paths,obstacles,origin);
 if(blocker==null)return null;
 const b=profile.fleet.find(a=>a.id===blocker),stand=state.occupied.find(o=>o.aircraftId===blocker)?.stand;
 return "parked "+(b?.registration??blocker)+(stand?" at stand "+stand.label:"")+" (aircraft clearance)";
}
export function requestLegacyGroundTow(profile,d,environment,action){
 const {airportId,aircraftId,standId}=action,tail=d.tails.find(t=>t.id===aircraftId),a=profile.fleet.find(a=>a.id===aircraftId),at=d.cursor,origin=tail?.location,data=environment?.ground?.[airportId];
 if(action.confirmed!==true||!a||!tail||origin?.id!==airportId||a.acquiredAt>at||tail.readyAt>at||tail.last&&(tail.last.arrival>at||tail.last.groundArrival?.blocked))throw Error("Select an available parked aircraft.");
 if(!data)throw Error("Download mapped airport infrastructure first.");
 if(profile.fleet.some(x=>x.location?.id===airportId&&x.acquiredAt>at))throw Error("Wait for pending aircraft deliveries at this airport before requesting a legacy tow.");
 if(d.groundTows?.[aircraftId]||!legacyTugAvailable(d.groundTows,airportId,a.modelId))throw Error("No available tug of the required game class; aircraft or tug already assigned.");
 const committed=committedTraffic(d);
 if(committed.some(f=>f.aircraftId===aircraftId&&f.arrival>at))throw Error("Ground tow waits for a quiet airport on this route: aircraft has a committed flight");
 const state=d.gateState??{occupied:[],reservations:[]},source=state.occupied.find(o=>o.aircraftId===aircraftId&&o.airportId===airportId)?.stand,target=environment?.stands?.[airportId]?.find(s=>s.id===standId);
 if(source?.parkingVersion!==2||!source.accessPath?.length)throw Error("Source stand "+(source?.label??"unknown")+" lacks a verified mapped lead-in.");
 if(target?.parkingVersion!==2||!target.accessPath?.length)throw Error("Destination stand "+(target?.label??standId)+" lacks a verified mapped lead-in.");
 const obstacles=parkedObstacles(profile,state,airportId,aircraftId,d.groundTows);
 const preview=prepareGroundTow({data,airportId,profile,aircraftId,targetStandId:standId,stands:[validateStand(target)],gateState:{...state,reservations:[...state.reservations,...legacyTowReservations(d)],occupied:state.occupied.map(o=>o.aircraftId===aircraftId?{...o,stand:validateStand(o.stand)}:o)},origin,checkRoute:plan=>{const hit=towDestinationConflict(plan,d.groundTows,origin,aircraftId);if(hit)return "Concurrent tow conflict with "+(profile.fleet.find(x=>x.id===hit.aircraftId)?.registration??hit.aircraftId)+": "+hit.reason;const conflict=committedTowConflict(plan,committed,origin,at,aircraftId);return conflict?"Ground tow waits for a quiet airport on this route: "+conflict:checkParkedRoute(plan,aircraftId,airportId,at,obstacles,origin,profile,state);}});
 if(preview.status!=="Planned")throw Error(preview.reason);
 const {vehicle:v,...base}=beginGroundTow(preview,at),j={...base,s:0,v:0,pose:v.pose,stage:"Coupling tug",requestedAt:at,stepAt:at,until:at+60000};
 const {assignmentPlan,...rest}=d;
 return {...rest,groundTows:{...d.groundTows,[aircraftId]:j}};
}
// Advance in game-clock seconds at legacy dispatch event boundaries, then at
// checkpoint end. Both stand claims remain protected until disconnection.
export function advanceLegacyTows(profile,jobs,gateState,tails,environment,at){
 let state=gateState;
 const airports=[...new Set(Object.values(jobs).map(j=>j.airportId))].sort((a,b)=>a-b);
 for(const airportId of airports){
  const group=()=>Object.values(jobs).filter(j=>j.airportId===airportId).sort((a,b)=>a.aircraftId-b.aircraftId);
  const initial=group(),origin=tails.get(initial[0].aircraftId)?.location,data=environment?.ground?.[airportId];
  // A diagnostic only: preserve the last confirmed motion and both claims.
  const freeze=reason=>{for(const j of initial)jobs[j.aircraftId]={...j,towHoldReason:reason,towBlockerRegistration:null};};
  if(!data||!origin){freeze("Tow paused: mapped airport infrastructure unavailable");continue;}
  // Freeze the complete airport group if any geometry is unavailable/stale.
  const checked=initial.map(j=>revalidateTowPlan(data,j.plan,origin,configuredTowCapacity(profile,j.airportId,j.plan.modelId,j.plan.target.id)));
  if(checked.some(p=>!p)){freeze("Tow paused: saved route does not match current mapped infrastructure");continue;}
  for(let i=0;i<initial.length;i++){const j=initial[i];jobs[j.aircraftId]={...j,plan:checked[i],...(j.towHoldReason?.startsWith("Tow paused:")?{towHoldReason:null,towBlockerRegistration:null}:{})};}
  let steps=0;
  while(group().length&&steps++<7200){
   const rows=group(),tick=Math.min(...rows.map(j=>j.stepAt))+1000;
   if(tick>at)break;
   // One authoritative simultaneous step for all moving aircraft. A later
   // requested job initially acts as a stationary obstacle until its first tick.
   const movers=[],staticJobs=[];
   for(const j of rows){
    if(j.stepAt>=tick||j.stage==="Coupling tug"||j.stage==="Disconnecting tug")staticJobs.push({id:j.aircraftId,modelId:j.plan.modelId,pose:j.pose,towAttached:true});
    else movers.push(vehicle(j));
   }
   const obstacles=parkedObstacles(profile,state,airportId,null,jobs);
   const choices=movers.length?stepLiveGround([...movers,...staticJobs,...obstacles],origin):[];
   for(const j of rows){
    if(j.stepAt>=tick)continue;
    let next={...j,stepAt:tick};
    if(j.stage==="Coupling tug"){
     if(tick>=j.until){next.stage=j.plan.paths[0].reverse?"Pushback":"Under tow";delete next.until;}
    }else if(j.stage==="Disconnecting tug"){
     if(tick>=j.until){
      state={...state,occupied:state.occupied.map(o=>o.aircraftId===j.aircraftId?{...o,stand:j.plan.target}:o)};
      delete jobs[j.aircraftId];continue;
     }
    }else{
     const v=movers.find(x=>x.id===j.aircraftId),result=choices.find(x=>x.id===j.aircraftId);
     const hold=result.blocker!=null&&result.v<.01&&!result.complete;
     const blockingTail=hold?profile.fleet.find(a=>a.id===result.blocker):null;
     next={...moveResult(j,v,result),stepAt:tick,towHoldReason:hold?(result.reason??"Ground clearance"):null,towBlockerRegistration:hold?(blockingTail?.registration??String(result.blocker)):null};
     if(next.stage==="Complete"){next.stage="Disconnecting tug";next.until=tick+60000;}
    }
    jobs[j.aircraftId]=next;
   }
  }
 }
 return state;
}
export function legacyTowMarker(j){return {...j.pose,phase:j.stage,parked:false,airborne:false,groundTowActive:true,towHoldReason:j.stage==="Holding"||j.towHoldReason?.startsWith("Tow paused:")?j.towHoldReason??null:null,towBlockerRegistration:j.stage==="Holding"?j.towBlockerRegistration??null:null,towMotion:towMotionSnapshot(j,j.stepAt),towEngagement:towEngagement(j,j.stepAt),towTugHeading:towTugHeading(j.plan.paths[j.leg],j.s,j.plan.modelId)};}
export function validateLegacyTows(raw,d,fleet){
 if(raw==null)return undefined;
 if(typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length>fleet.length)throw Error("Invalid legacy tow state");
 const out={},classes=new Set(),targets=new Set();
 for(const [key,j] of Object.entries(raw)){
  const a=fleet.find(a=>a.id===j?.aircraftId),t=d.tails.find(t=>t.id===j?.aircraftId),p=j?.plan,path=p?.paths?.[j?.leg],service=["Coupling tug","Disconnecting tug"].includes(j?.stage);
  if(!a||!t||String(j.aircraftId)!==key||t.location.id!==j.airportId||classes.has(j.airportId+":"+tugClass(p?.modelId))||j.version!==1||p?.version!==1||p.modelId!==a.modelId||!Array.isArray(p.paths)||p.paths.length<1||p.paths.length>2||!path?.parts?.length||path.parts.length>40000||!Number.isFinite(path.length)||!Number.isFinite(j.s)||j.s<0||j.s>path.length+1e-6||!Number.isFinite(j.v)||j.v<0||j.v>(path.reverse?4:15)*.514444+1e-6||!["Coupling tug","Pushback","Under tow","Holding","Disconnecting tug"].includes(j.stage)||!Number.isSafeInteger(j.requestedAt)||!Number.isSafeInteger(j.stepAt)||j.requestedAt>j.stepAt||j.stepAt>d.cursor||service&&(!Number.isSafeInteger(j.until)||j.until<j.stepAt||j.v!==0)||!service&&j.until!=null)throw Error("Invalid saved legacy tow");
  const source=validateStand(p.source),target=validateStand(p.target);
  if(source.id===target.id||!d.gateState?.occupied.some(o=>o.aircraftId===a.id&&o.airportId===j.airportId&&o.stand.id===source.id)||!same(livePose(path,j.s,j.v),j.pose))throw Error("Invalid saved legacy tow pose");
  const slot=j.airportId+":"+tugClass(p.modelId),dest=j.airportId+":"+target.id;
  if(!tugClass(p.modelId)||targets.has(dest)||d.gateState.occupied.some(o=>o.airportId===j.airportId&&o.stand.id===target.id))throw Error("Invalid saved tug allocation or destination");
  classes.add(slot);targets.add(dest);out[key]=copy(j);
 }
 return out;
}
