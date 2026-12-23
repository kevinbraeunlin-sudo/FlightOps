// Isolated exact gate forecast test using the already staged shared POE.
// Only the existing five aircraft move; inbound requests are allocation probes.
import assert from "node:assert/strict";
import {advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
import {runwayBarriers,liveShape,liveShapesConflict} from "../src/liveAircraftGround.js";
import {liveGroundPreviewPath} from "../src/liveGroundPreviewPath.js";
import {offset,airportRunwayCandidates} from "../src/runwayPlanning.js";
import {forecastStandRelease,standReleaseArrivalETA} from "../src/progressiveStandRelease.js";
import {arrivalStandPool,reserveArrivalStand} from "../src/progressiveArrivalStand.js";
import {createArrivalPlanProbe} from "../src/progressiveArrivalPlan.js";

const CASES={18:{modelId:"787-8",standId:"xp-stand/18",ownerId:4,label:"T1 Gate 18 (B747)"},22:{modelId:"a350-900ulr",standId:"xp-stand/21",ownerId:5,label:"T1 Gate 22"},"224X":{modelId:"787-8",standId:"xp-stand/102",ownerId:4,label:"Terminal 2 224X",icao:"EDDM"},250:{modelId:"a350-900ulr",standId:"xp-stand/115",ownerId:5,label:"Apron 2 Satellite 250",icao:"EDDM"}};
export function verifyGateRelease(f,gate){
 const c=CASES[gate];assert.ok(c,"Unknown gate diagnostic");
 const {modelId,standId,ownerId,label}=c,MIN=60000,airport=f.scenario.mappedAirports.find(a=>a.icao===(c.icao??"MMMX"));
 assert.ok(airport);const heading=c.icao==="EDDM"?80:230;
 const stand=f.ctx.environmentAt(f.start).stands[airport.id].find(s=>s.id===standId);
 assert.ok(stand);assert.equal(stand.label,label);if(!c.icao)assert.equal((f.initial.parkedStands??f.initial.initialStands)[ownerId].id,standId);
 const ownerFleet=f.ctx.profile.fleet.find(t=>t.id===ownerId);
 assert.equal(ownerFleet.modelId,modelId);
 const inbound={id:6,modelId,airportId:null,phase:"Airborne",flightKey:"probe-inbound"},competitor={...inbound,id:7,flightKey:"probe-competitor"};
 const ctx={...f.ctx,data:f.ctx.groundByAirport[airport.id],profile:{...f.ctx.profile,homebase:airport,fleet:[...f.ctx.profile.fleet,...[6,7].map(id=>({...ownerFleet,id}))]}};
 const route=ctx.profile.routes.find(r=>r.destination.id===airport.id&&r.modelIds.includes(modelId)),barriers=runwayBarriers(ctx.data,airport);
 const vehicles=s=>s.tails.filter(t=>t.airportId===airport.id).flatMap(t=>{
  const g=s.records[t.flightKey]?.groundPreview,p=(s.parkedStands??s.initialStands)[t.id],pose=g?.pose??(p&&{...p.position,heading:p.heading,groundSpeedKt:0});
  if(!pose)return [];
  const m=g?.motion,active=m&&!m.complete&&["Pushback","Taxi-out","Taxi-in"].includes(g.stage);
  return [{id:t.id,modelId:t.modelId,pose,...(active?{path:liveGroundPreviewPath(t,g),s:m.s,v:m.v,end:m.end}:{})}];
 });
 const snapshot=(s,r)=>({...s,tails:[...s.tails,inbound,competitor],records:{...s.records,"probe-inbound":r,"probe-competitor":{...r,aircraftId:7,arrivalStand:undefined}}});
 let state=f.initial,accepted=null;
 const duties=Object.values(state.records).filter(r=>r.aircraftId===ownerId).sort((a,b)=>a.scheduled-b.scheduled);
 const first=duties.find(r=>r.originId===airport.id);
 assert.ok(first);const departureMinute=(first.scheduled-f.start)/MIN;
 assert.ok(Number.isInteger(departureMinute));
 const evidence=[];
 for(const minute of [20,15,13,10,5,3,1].map(n=>departureMinute-n)){
  const at=f.start+minute*MIN;state=advanceLiveProgressiveDay(state,at,f.ctx);
  const t=state.tails.find(x=>x.id===ownerId),owner=state.records[t.flightKey];
  assert.equal((state.parkedStands??state.initialStands)[ownerId].id,standId);assert.equal(t.airportId,airport.id);assert.equal(owner.actual.OUT,undefined);
  if(c.icao){const prior=Object.values(state.records).find(r=>r.aircraftId===ownerId&&r.destinationId===airport.id&&r.scheduled<first.scheduled);assert.ok(prior?.actual.IN<at,"Actual previous arrival required");assert.equal(prior.arrivalStand?.stand?.id,standId);}
  const r={aircraftId:6,routeId:route.id,originId:route.origin.id,destinationId:airport.id,scheduled:at-12*60*MIN,estimatedArrival:at+30*MIN,actual:{OUT:at-12*60*MIN,OFF:at-11.9*60*MIN},groundPreview:{pose:{...offset(airport,(heading+180)%360,160),heading,groundSpeedKt:360,altitudeFt:25000,airborne:true},center:{remainingNm:160,stage:"Cruise"}}};
  const vs=vehicles(state),s=snapshot(state,r),eta=standReleaseArrivalETA(r,at,airport),diagnostics=[];
  const release=forecastStandRelease(ctx,s,{aircraftId:ownerId,airportId:airport.id,stand},inbound,stand,at,eta,barriers,vs,x=>diagnostics.push(x));
  const runways=airportRunwayCandidates(airport,heading,"arrival",ctx.environmentAt(at),ctx.profile,modelId),probe=createArrivalPlanProbe(ctx,inbound,r,at,barriers,runways);
  const plan=probe(stand),reservation=reserveArrivalStand(ctx,s,inbound,r,at,barriers,vs,"Early arrival planning",null,probe);
  if(reservation.status==="Reserved"&&!accepted){
   assert.equal(reservation.stand.id,standId);assert.equal(reservation.releaseForecast?.aircraftId,ownerId);
   accepted={r:{...r,arrivalStand:reservation},probe,at};
   const shared=snapshot(state,accepted.r);
   assert.equal(reserveArrivalStand(ctx,shared,competitor,shared.records["probe-competitor"],at,barriers,vs,"Early arrival planning",null,probe).status,"Pending");
  }
  evidence.push({minute,phase:t.phase,neighborPhases:state.tails.filter(x=>x.id!==ownerId).map(x=>({id:x.id,phase:x.phase})),release,diagnostics,arrivalPlan:plan?{runwayEnd:plan.runwayEnd,exitRef:plan.exitRef,taxiDistanceM:plan.taxiDistanceM}:null,reservation:reservation.status});
  assert.equal(arrivalStandPool(ctx,s,inbound,r,at,barriers,vs).pick([stand]),null);
 }
 console.log("GATE"+gate+"_FORECAST "+JSON.stringify(evidence));
 assert.ok(accepted,"Expected a verified conditional Gate "+gate+" reservation before departure");
 const ownerKey=state.tails.find(x=>x.id===ownerId).flightKey,initialForecast=accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt;
 const continuity=[];let lastCheck=-Infinity,lastStage=null;
 let obstructed=false,clearAt=null,vs=[];
 for(let at=f.start+departureMinute*MIN;at<=f.start+(departureMinute+20)*MIN;at+=1000){
  state=advanceLiveProgressiveDay(state,at,f.ctx);
  if(state.records[ownerKey].actual.OUT==null)continue;
  vs=vehicles(state);
  const owner=vs.find(v=>v.id===ownerId),s=snapshot(state,accepted.r);
  if(owner&&liveShapesConflict([liveShape({...stand.position,heading:stand.heading},modelId,airport)],[liveShape(owner.pose,modelId,airport)])){
   assert.equal(arrivalStandPool(ctx,s,inbound,accepted.r,at,barriers,vs).pick([stand]),null);obstructed=true;
   const g=state.records[ownerKey].groundPreview,stage=g.stage+":"+(g.tugService?.stage??"");
   if(at-lastCheck>=30000||stage!==lastStage){
    const next=reserveArrivalStand(ctx,s,inbound,accepted.r,at,barriers,vs,"Approach",null,accepted.probe);
    assert.equal(next.status,"Reserved",JSON.stringify({gate,at,stage,reason:next.reason,ownerReason:g.reason,blocker:g.blocker,motion:g.motion}));
    assert.equal(next.assignedAt,accepted.at);assert.equal(next.releaseForecast?.aircraftId,ownerId);assert.equal(next.releaseForecast?.moving,true);
    accepted.r.arrivalStand=next;const shared=snapshot(state,accepted.r);
    assert.equal(reserveArrivalStand(ctx,shared,competitor,shared.records["probe-competitor"],at,barriers,vs,"Approach",null,accepted.probe).status,"Pending");
    continuity.push({at,stage,predictedAt:next.releaseForecast.estimatedReleaseAt,s:g.motion.s,v:g.motion.v});lastCheck=at;lastStage=stage;
   }
   continue;
  }
  if(obstructed&&arrivalStandPool(ctx,s,inbound,accepted.r,at,barriers,vs).pick([stand])){clearAt=at;break;}
 }
 assert.ok(obstructed&&clearAt!==null,"Actual owner departure must physically clear Gate "+gate);
 assert.ok(clearAt<=initialForecast,"Actual vacancy later than initial conservative forecast");
 assert.ok(continuity.length>0,"Moving-owner revalidation must be exercised");
 const confirmed=reserveArrivalStand(ctx,snapshot(state,accepted.r),inbound,accepted.r,clearAt,barriers,vs,"Approach",null,accepted.probe);
 assert.equal(confirmed.status,"Reserved");assert.equal(confirmed.assignedAt,accepted.at);assert.equal(confirmed.releaseForecast,undefined);assert.equal(accepted.r.actual.ON,undefined);assert.equal(accepted.r.actual.IN,undefined);
 const result={airport:airport.icao,gate:stand.label,standId,modelId,assignedAt:accepted.at,predictedAt:initialForecast,lastPrediction:accepted.r.arrivalStand.releaseForecast.estimatedReleaseAt,continuity,actualClearAt:clearAt,out:state.records[ownerKey].actual.OUT,stage:state.records[ownerKey].groundPreview?.stage,releaseStage:accepted.r.arrivalStand.releaseForecast.releaseStage,motionSeconds:accepted.r.arrivalStand.releaseForecast.motionSeconds,arrivalPlan:accepted.r.arrivalStand.arrivalPlan,evidence};
 console.log("GATE"+gate+"_ACTUAL_RELEASE "+JSON.stringify(result));
 return result;
}

export function verifyGate18Release(f){return verifyGateRelease(f,18);}

// Actual inbound and departure share one POE state; no hypothetical records.
// Verify the engine's own scheduled rechecks rather than calling the allocator.
export function verifyActualConditionalTransfer(f){
 const MIN=60000,airport=f.scenario.mappedAirports[0],stand=f.ctx.environmentAt(f.start).stands[airport.id].find(s=>s.id==="xp-stand/57");
 assert.ok(stand);const records=Object.entries(f.initial.records);
 const [ownerKey]=records.filter(([,r])=>r.aircraftId===1&&r.originId===airport.id).sort((a,b)=>a[1].scheduled-b[1].scheduled).at(-1);
 const [inboundKey]=records.find(([,r])=>r.aircraftId===2&&r.destinationId===airport.id);
 let state=advanceLiveProgressiveDay(f.initial,f.start+740*MIN,f.ctx),assignedAt=null,conditional=false,moving=false,confirmed=false;
 const evidence=[];let priorSignature=null;
 for(let at=f.start+740*MIN;at<=f.start+840*MIN;at+=15000){
  state=advanceLiveProgressiveDay(state,at,f.ctx);
  const r=state.records[inboundKey],owner=state.records[ownerKey],a=r.arrivalStand,g=owner.groundPreview;
  const signature=JSON.stringify([a?.status,a?.stand?.id,a?.assignedAt,a?.releaseForecast?.checkedAt,a?.releaseForecast?.moving,g?.stage,g?.tugService?.stage]);
  if(signature!==priorSignature){evidence.push({at,status:a?.status,stand:a?.stand?.id,assignedAt:a?.assignedAt,forecast:a?.releaseForecast,ownerStage:g?.stage,ownerTug:g?.tugService?.stage,ownerOut:owner.actual.OUT,inboundActual:r.actual,reason:a?.reason});priorSignature=signature;}
  if(a?.status==="Reserved"&&a.releaseForecast){
   assert.equal(a.stand.id,stand.id);assert.equal(a.releaseForecast.aircraftId,1);assert.equal(a.releaseForecast.flightKey,ownerKey);
   if(assignedAt===null)assignedAt=a.assignedAt;
   conditional=true;if(a.releaseForecast.moving){assert.ok(owner.actual.OUT!=null);moving=true;}
  }
  if(conditional){assert.ok(["Reserved","Occupied"].includes(a?.status),"Lost actual conditional claim at "+new Date(at).toISOString()+" "+JSON.stringify(evidence.slice(-3)));assert.equal(a.assignedAt,assignedAt);assert.equal(a.stand.id,stand.id);if(!a.releaseForecast)confirmed=true;}
  if(r.actual.IN!=null)break;
 }
 const r=state.records[inboundKey],owner=state.records[ownerKey];
 const result={conditional,moving,confirmed,assignedAt,ownerActual:owner.actual,inboundActual:r.actual,arrivalStand:r.arrivalStand,leadMinutes:(r.actual.ON-assignedAt)/MIN,evidence};
 console.log("ACTUAL_CONDITIONAL_TRANSFER "+JSON.stringify(result));
 assert.ok(conditional&&moving&&confirmed,"Actual engine must retain and reforecast a moving-owner reservation before confirming vacancy");
 assert.ok([r.actual.OUT,r.actual.OFF,r.actual.ON,r.actual.IN].every(Number.isFinite)&&r.actual.OUT<r.actual.OFF&&r.actual.OFF<r.actual.ON&&r.actual.ON<r.actual.IN,"Actual ordered inbound milestones required");
 assert.equal(r.arrivalStand.stand.id,stand.id);assert.ok(result.leadMinutes>=20,"Reservation lead below twenty minutes");
 return result;
}
