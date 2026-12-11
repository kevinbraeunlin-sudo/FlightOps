// Legacy checkpoint adapter. Reuses the authoritative shared ground movement
// primitives; no instant stand assignment. Until legacy traffic can yield in
// the same controller, permit only an idle airport and hold new dispatch there.
import {prepareGroundTow,planTowRoute,beginGroundTow,advanceGroundTow} from "./groundTow.js";
import {livePose,stepLiveGround} from "./liveAircraftGround.js";
import {validateStand} from "./gatePlanning.js";
import {towTugHeading,towEngagement} from "./towTugPose.js";
import {towMotionSnapshot} from "./towMapMotion.js";
const copy=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const legacyTowJobs=d=>Object.values(d?.groundTows??{});
export const legacyTowAirportLocked=(jobs,id)=>Object.values(jobs??{}).some(j=>j.airportId===id);
export function legacyTowReservations(d){return legacyTowJobs(d).map(j=>({aircraftId:j.aircraftId,airportId:j.airportId,stand:j.plan.target,tow:true}));}
function committedTraffic(d,id,at){return [...d.flights,...d.tails.map(t=>t.last).filter(Boolean)].some(f=>f.aircraftId!=null&&f.arrival>at&&(f.origin.id===id||f.destination.id===id));}
function parkedObstacles(profile,gateState,airportId,aircraftId){return (gateState?.occupied??[]).filter(o=>o.airportId===airportId&&o.aircraftId!==aircraftId&&o.stand.position).flatMap(o=>{const a=profile.fleet.find(x=>x.id===o.aircraftId);return a?[{id:a.id,modelId:a.modelId,pose:{...o.stand.position,heading:o.stand.heading}}]:[];});}
function vehicle(j){const path=j.plan.paths[j.leg];return {id:j.aircraftId,modelId:j.plan.modelId,path,s:j.s,v:j.v,end:path.length,pose:j.pose,priority:j.requestedAt};}
function move(j,obstacles,origin){
 const v=vehicle(j),result=stepLiveGround([v,...obstacles],origin).find(x=>x.id===j.aircraftId),next=advanceGroundTow({...j,vehicle:v},result);
 const {vehicle:out,...rest}=next;
 return {...rest,s:out.s,v:out.v,pose:out.pose};
}
export function requestLegacyGroundTow(profile,d,environment,action){
 const {airportId,aircraftId,standId}=action,tail=d.tails.find(t=>t.id===aircraftId),a=profile.fleet.find(a=>a.id===aircraftId),at=d.cursor,origin=tail?.location,data=environment?.ground?.[airportId];
 if(action.confirmed!==true||!a||!tail||origin?.id!==airportId||a.acquiredAt>at||tail.readyAt>at||tail.last&&(tail.last.arrival>at||tail.last.groundArrival?.blocked))throw Error("Select an available parked aircraft.");
 if(!data)throw Error("Download mapped airport infrastructure first.");
 if(profile.fleet.some(x=>x.location?.id===airportId&&x.acquiredAt>at))throw Error("Wait for pending aircraft deliveries at this airport before requesting a legacy tow.");
 if(legacyTowAirportLocked(d.groundTows,airportId)||committedTraffic(d,airportId,at))throw Error("Ground tow waits for a quiet airport: an active tow or committed flight is using this airport. Legacy traffic cannot yet yield to tugs.");
 const state=d.gateState??{occupied:[],reservations:[]},source=state.occupied.find(o=>o.aircraftId===aircraftId&&o.airportId===airportId)?.stand,target=environment?.stands?.[airportId]?.find(s=>s.id===standId);
 if(source?.parkingVersion!==2||target?.parkingVersion!==2||!source.accessPath||!target.accessPath)throw Error("Verified mapped parking lead-ins required.");
 const preview=prepareGroundTow({data,airportId,profile,aircraftId,targetStandId:standId,stands:[validateStand(target)],gateState:{...state,occupied:state.occupied.map(o=>o.aircraftId===aircraftId?{...o,stand:validateStand(o.stand)}:o)},origin});
 if(preview.status!=="Planned")throw Error(preview.reason);
 const {vehicle:v,...base}=beginGroundTow(preview,at),j={...base,s:0,v:0,pose:v.pose,stage:"Coupling tug",requestedAt:at,stepAt:at,until:at+60000};
 // Reject a route which cannot reach its destination with the present
 // parked obstacles. No changes to the game during this bounded preview.
 const obstacles=parkedObstacles(profile,state,airportId,aircraftId);
 let probe={...j,stage:v.path.reverse?"Pushback":"Under tow"},stuck=0;
 for(let i=0;i<3600&&probe.stage!=="Complete";i++){const prev=probe;probe=move(probe,obstacles,origin);stuck=probe.leg===prev.leg&&Math.abs(probe.s-prev.s)<1e-5?stuck+1:0;if(stuck>5)break;}
 if(probe.stage!=="Complete")throw Error("Tow route blocked by parked aircraft or exceeds the supported travel limit.");
 const {assignmentPlan,...rest}=d;
 return {...rest,groundTows:{...d.groundTows,[aircraftId]:j}};
}
// Advance in game-clock seconds at legacy dispatch event boundaries, then at
// checkpoint end. The airport remains locked until the tug disconnects.
export function advanceLegacyTows(profile,jobs,gateState,tails,environment,at){
 let state=gateState;
 for(const j of Object.values(jobs)){
  const tail=tails.get(j.aircraftId),origin=tail?.location,data=environment?.ground?.[j.airportId];
  if(!data||!origin)continue; // hold and retain both claims if data unavailable
  const p=planTowRoute(data,j.plan.modelId,j.plan.source,j.plan.target,origin);
  if(!p||!same(p.paths,j.plan.paths))continue;
  const obstacles=parkedObstacles(profile,state,j.airportId,j.aircraftId);
  let next=j,steps=0;
  while(next.stepAt+1000<=at&&steps++<7200){
   const tick=next.stepAt+1000;
   if(next.stage==="Coupling tug"){next={...next,stepAt:tick};if(tick>=next.until){next.stage=next.plan.paths[0].reverse?"Pushback":"Under tow";delete next.until;}continue;}
   if(next.stage==="Disconnecting tug"){
    next={...next,stepAt:tick};if(tick<next.until)continue;
    state={...state,occupied:state.occupied.map(o=>o.aircraftId===next.aircraftId?{...o,stand:next.plan.target}:o)};
    delete jobs[next.aircraftId];next=null;break;
   }
   const old=next;next={...move(next,obstacles,origin),stepAt:tick};
   if(next.stage==="Complete"){next.stage="Disconnecting tug";next.until=tick+60000;}
   if(next.stage==="Holding"&&next.v===0&&next.s===old.s){next.stepAt=at;break;}
  }
  if(next)jobs[j.aircraftId]=next;
 }
 return state;
}
export function legacyTowMarker(j){return {...j.pose,phase:j.stage,parked:false,airborne:false,groundTowActive:true,towMotion:towMotionSnapshot(j,j.stepAt),towEngagement:towEngagement(j,j.stepAt),towTugHeading:towTugHeading(j.plan.paths[j.leg],j.s,j.plan.modelId)};}
export function validateLegacyTows(raw,d,fleet){
 if(raw==null)return undefined;
 if(typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length>fleet.length)throw Error("Invalid legacy tow state");
 const out={},airports=new Set();
 for(const [key,j] of Object.entries(raw)){
  const a=fleet.find(a=>a.id===j?.aircraftId),t=d.tails.find(t=>t.id===j?.aircraftId),p=j?.plan,path=p?.paths?.[j?.leg],service=["Coupling tug","Disconnecting tug"].includes(j?.stage);
  if(!a||!t||String(j.aircraftId)!==key||t.location.id!==j.airportId||airports.has(j.airportId)||j.version!==1||p?.version!==1||p.modelId!==a.modelId||!Array.isArray(p.paths)||p.paths.length<1||p.paths.length>2||!path?.parts?.length||path.parts.length>4000||!Number.isFinite(path.length)||!Number.isFinite(j.s)||j.s<0||j.s>path.length+1e-6||!Number.isFinite(j.v)||j.v<0||j.v>(path.reverse?4:15)*.514444+1e-6||!["Coupling tug","Pushback","Under tow","Holding","Disconnecting tug"].includes(j.stage)||!Number.isSafeInteger(j.requestedAt)||!Number.isSafeInteger(j.stepAt)||j.requestedAt>j.stepAt||j.stepAt>d.cursor||service&&(!Number.isSafeInteger(j.until)||j.until<j.stepAt||j.v!==0)||!service&&j.until!=null)throw Error("Invalid saved legacy tow");
  const source=validateStand(p.source),target=validateStand(p.target);
  if(source.id===target.id||!d.gateState?.occupied.some(o=>o.aircraftId===a.id&&o.airportId===j.airportId&&o.stand.id===source.id)||!same(livePose(path,j.s,j.v),j.pose))throw Error("Invalid saved legacy tow pose");
  airports.add(j.airportId);out[key]=copy(j);
 }
 return out;
}
