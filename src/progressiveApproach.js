// POE-06 Approach II: automatic terminal navigation and bounded sequencing holds.
// No published procedures, terrain clearance, ILS receiver, landing or real-world ATC.
import {approachPoints,airportRunwayCandidates,bearing,distance,offset} from "./runwayPlanning.js";
import {performanceProfile,pinnedPerformanceVersion,casToTas,tasToCas} from "./flightPerformance.js";
import {finalSpeedTarget} from "./finalSpeed.js";
import {departureHeadingError,departureTurnProfile,departureTurnRate} from "./progressiveDeparture.js";
const RAD=Math.PI/180,clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),norm=h=>((h%360)+360)%360;
const valid=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
const validPose=p=>valid(p)&&p.airborne===true&&[p.altitudeFt,p.heading,p.groundSpeedKt].every(Number.isFinite)&&p.groundSpeedKt>0;
const copy=x=>JSON.parse(JSON.stringify(x));
export const APPROACH_TOWER_NM=8,APPROACH_MIN_INTERCEPT_NM=6;
export const approachActive=a=>!!a&&["Entry","Downwind","Base","Final","Hold","Go-around"].includes(a.stage);
export function finalCoordinates(runway,pose){
 const angle=departureHeadingError(runway.heading+180,bearing(runway.threshold,pose))*RAD,nm=distance(runway.threshold,pose);
 return {alongNm:nm*Math.cos(angle),crossNm:nm*Math.sin(angle)};
}
// Simulator-only missed approach: runway track until 5 NM beyond the far end,
// with a bounded climb and no descent if already above the circuit altitude.
export const MISSED_STRAIGHT_NM=5,MISSED_CIRCUIT_AGL_FT=4000;
export function stepMissedApproach(runway,fieldFt,modelId,pose,dt){
 const turn=departureTurnProfile(modelId),targetAltitude=fieldFt+MISSED_CIRCUIT_AGL_FT;
 const altitudeFt=Math.max(pose.altitudeFt,Math.min(targetAltitude,pose.altitudeFt+1800*dt/60));
 const desired=casToTas(220,altitudeFt),speed=pose.groundSpeedKt+clamp(desired-pose.groundSpeedKt,-1.5*dt,1.5*dt),mean=(pose.groundSpeedKt+speed)/2;
 const delta=clamp(departureHeadingError(pose.heading,runway.heading),-departureTurnRate(mean,turn.bankDeg)*dt,departureTurnRate(mean,turn.bankDeg)*dt);
 const heading=norm(pose.heading+delta),point=offset(pose,norm(pose.heading+delta/2),mean*dt/3600);
 const nextPose={...pose,...point,heading,groundSpeedKt:speed,iasKt:tasToCas(speed,altitudeFt),altitudeFt,aglFt:altitudeFt-fieldFt,airborne:true};
 const coords=finalCoordinates(runway,nextPose),beyondNm=-coords.alongNm-distance(runway.threshold,runway.opposite);
 return {pose:nextPose,beyondNm,verticalRateFpm:(altitudeFt-pose.altitudeFt)*60/dt,complete:beyondNm>=MISSED_STRAIGHT_NM&&altitudeFt>=targetAltitude-1};
}
// Crosswind entry fix is ahead of the actual missed-approach release point.
// Prefer outward turns at parallel runways. The existing bank-limited
// Entry -> Downwind -> Base -> Final guidance flies the rest of the circuit.
export function rejoinMissedApproach(a,pose,at){
 const rw=a.runway,side=rw.ident.endsWith("L")?-1:rw.ident.endsWith("R")?1:approachPoints(rw,pose).side;
 const along=Math.max(distance(rw.threshold,rw.opposite)+MISSED_STRAIGHT_NM,-finalCoordinates(rw,pose).alongNm);
 const start=offset(offset(rw.threshold,rw.heading,along+1.5),rw.heading+side*90,5);
 const base=offset(offset(rw.threshold,rw.heading+180,13),rw.heading+side*90,5),intercept=offset(rw.threshold,rw.heading+180,13);
 const {completedAt,reason,sequence,speedInstruction,holdTurnDeg,holdStartedAt,...rest}=a;
 return {...rest,stage:"Entry",points:{start,base,intercept,side},downwindExtensionNm:0,initialPose:{...pose},startedAt:at,lastAt:at,legStartedAt:at,runwaySelectedAt:at,runwayCheckedAt:at,holdCount:0,runwayUnavailable:false,aligned:false,stabilized:false,missedRejoinAt:at,verticalRateFpm:0};
}
export function beginApproachGoAround(a,reason){
 return {...a,stage:"Go-around",goAroundAt:a.lastAt,goAroundCount:(a.goAroundCount??0)+1,goAroundReason:reason,sequence:null,speedInstruction:null,aligned:false,stabilized:false};
}
function choosePattern(runway,pose,field){
 const coords=finalCoordinates(runway,pose),error=Math.abs(departureHeadingError(pose.heading,runway.heading));
 if(coords.alongNm>=12&&Math.abs(coords.crossNm)<=1.5&&error<=35&&pose.altitudeFt<=field+5500)return {stage:"Final",points:null};
 const a=approachPoints(runway,pose);
 // Slightly wider downwind than the legacy preview to permit bank-limited widebody turns.
 const start=offset(offset(runway.threshold,runway.heading,2),runway.heading+a.side*90,5);
 const base=offset(offset(runway.threshold,runway.heading+180,13),runway.heading+a.side*90,5);
 const intercept=offset(runway.threshold,runway.heading+180,13);
 return {stage:"Entry",points:{start,base,intercept,side:a.side}};
}
export function beginApproach(handoff,destination,modelId,at,env,profile=null,assignedRunway=null){
 const performanceVersion=pinnedPerformanceVersion(handoff),p=performanceProfile(modelId,performanceVersion),pose=handoff?.pose;
 if(handoff?.status!=="Awaiting Approach"||handoff.modelId!==modelId||handoff.at!==at||!p||!validPose(pose)||!valid(destination)||!valid(handoff.destination)||distance(destination,handoff.destination)>.01)throw Error("Invalid Approach handoff");
 const base={version:1,performanceVersion,startedAt:at,lastAt:at,initialPose:{...pose},flightKey:handoff.flightKey,routeId:handoff.routeId,modelId,actualOff:handoff.actualOff,destinationId:destination.id??null,destination:{lat:destination.lat,lng:destination.lng},upstreamConflict:!!(handoff.centerCoordinationUnresolved||handoff.departureCoordinationUnresolved)};
 const candidates=airportRunwayCandidates(destination,pose.heading,"arrival",env,profile,modelId);
 const r=candidates.find(x=>x.ident===assignedRunway)??candidates[0];
 if(!r)return {...base,stage:"Unavailable",reason:"No compatible arrival runway geometry"};
 const field=Number.isFinite(destination.elevationFt)?destination.elevationFt:null;
 if(field==null)return {...base,stage:"Unavailable",reason:"Destination elevation unavailable"};
 // Snapshot geometry only. Avoid copying provider weather or mutable runway catalogues into motion state.
 const runway={ident:r.ident,threshold:{lat:r.threshold.lat,lng:r.threshold.lng},opposite:{lat:r.opposite.lat,lng:r.opposite.lng},heading:r.heading,lengthFt:r.lengthFt,operatingFlow:r.operatingFlow??null};
 const pattern=choosePattern(runway,pose,field);
 return {...base,...pattern,runway,fieldFt:field,runwaySelectedAt:at,legStartedAt:at,verticalRateFpm:0};
}
export const APPROACH_RUNWAY_RECHECK_MS=30000;
export function reassessApproachRunway(a,pose,destination,at,env,profile=null){
 if(!approachActive(a))return a;
 const candidates=airportRunwayCandidates(destination,pose.heading,"arrival",env,profile,a.modelId),current=candidates.find(r=>r.ident===a.runway.ident),best=candidates[0];
 const checked={...a,runwayCheckedAt:at,runwayUnavailable:!current};
 const early=a.stage==="Entry"||a.stage==="Downwind";
 const significant=!!current&&!!best&&best.ident!==current.ident&&Number.isFinite(best.headwindKt)&&Number.isFinite(current.headwindKt)&&best.headwindKt-current.headwindKt>=5&&at-a.runwaySelectedAt>=60000;
 // Late final/base geometry stays locked. Invalid runway is not eligible for handoff;
 // the sequence controller delays it, and an early rejoin may then reselect.
 if(!early||!best||!(!current||significant)||(a.runwayReplans??0)>=2)return checked;
 const runway={ident:best.ident,threshold:{lat:best.threshold.lat,lng:best.threshold.lng},opposite:{lat:best.opposite.lat,lng:best.opposite.lng},heading:best.heading,lengthFt:best.lengthFt,operatingFlow:best.operatingFlow??null};
 return {...checked,...choosePattern(runway,pose,a.fieldFt),downwindExtensionNm:0,runway,runwayUnavailable:false,runwaySelectedAt:at,legStartedAt:at,runwayReplans:(a.runwayReplans??0)+1,previousRunway:a.runway.ident,runwayChangeReason:current?"Significant wind preference":"Previous runway unavailable"};
}
// Extend both base and intercept along the runway reciprocal, never move the aircraft.
export const MAX_DOWNWIND_EXTENSION_NM=8;
export function extendDownwind(a,requestedNm){
 if(a.stage!=="Downwind"||!a.points||!Number.isFinite(requestedNm)||requestedNm<=0)return a;
 const used=a.downwindExtensionNm??0,delta=Math.min(requestedNm,MAX_DOWNWIND_EXTENSION_NM-used);
 if(delta<=0)return a;
 const heading=a.runway.heading+180;
 return {...a,downwindExtensionNm:used+delta,points:{...a.points,base:offset(a.points.base,heading,delta),intercept:offset(a.points.intercept,heading,delta)}};
}
function stageTarget(a,pose){
 if(a.stage==="Entry")return a.points.start;
 if(a.stage==="Downwind")return a.points.base;
 if(a.stage==="Base")return a.points.intercept;
 const c=finalCoordinates(a.runway,pose);
 return offset(a.runway.threshold,a.runway.heading+180,Math.max(0,c.alongNm-3));
}
function targetIas(stage){return stage==="Entry"?230:stage==="Downwind"?220:stage==="Base"?200:180;}
// Fly-by lead distance is based on the change of course, not a constant
// radius around the fix. A near reversal still requires a bounded intercept.
export function approachTurnLead(pose,fix,outbound,turn){
 const rate=departureTurnRate(pose.groundSpeedKt,turn.bankDeg);
 const radius=pose.groundSpeedKt/3600/(rate*RAD);
 const angle=Math.abs(departureHeadingError(bearing(pose,fix),outbound));
 return clamp(radius*Math.tan(Math.min(140,angle)*RAD/2),.12,Math.min(5,Math.max(.5,radius*2.7)));
}
// Guide toward a point ahead on the actual downwind leg rather than
// chasing its end fix from an offset position. This captures its track.
function downwindTarget(a,pose){
 const start=a.points.start,end=a.points.base,course=bearing(start,end);
 const along=distance(start,pose)*Math.cos(departureHeadingError(course,bearing(start,pose))*RAD);
 const remaining=distance(start,end);
 return offset(start,course,clamp(along+3,0,remaining));
}
function nextCourse(a,stage){
 return stage==="Entry"?bearing(a.points.start,a.points.base):stage==="Downwind"?bearing(a.points.base,a.points.intercept):a.runway.heading;
}
export function stepApproach(a,pose,at,command=null){
 if(!approachActive(a)||at===a.lastAt)return {approach:a,pose};
 const p=performanceProfile(a.modelId,pinnedPerformanceVersion(a)),turn=departureTurnProfile(a.modelId),dt=(at-a.lastAt)/1000;
 if(!p||!turn||!validPose(pose)||!Number.isFinite(dt)||dt<=0||dt>1)throw Error("Invalid Approach motion step");
 if(a.stage==="Downwind"&&!command?.hold&&!a.runwayUnavailable)a=extendDownwind(a,command?.extendDownwindNm);
 let stage=a.stage,legStartedAt=a.legStartedAt;
 if(stage==="Final"&&command?.goAroundReason){a=beginApproachGoAround(a,command.goAroundReason);stage=a.stage;}
 if(stage==="Go-around"){
  const n=stepMissedApproach(a.runway,a.fieldFt,a.modelId,pose,dt),next={...a,lastAt:at,missedBeyondNm:n.beyondNm,verticalRateFpm:n.verticalRateFpm};
  return {pose:n.pose,approach:n.complete?rejoinMissedApproach(next,n.pose,at):next};
 }
 // A denied merge is a moving, bank-limited orbit, not an airborne stop.
 // Rejoin a new synthetic pattern from the actual pose after a full orbit.
 if(command?.hold&&stage!=="Hold"){
  if((a.holdCount??0)>=3)return {pose,approach:{...a,stage:"Unresolved",lastAt:at,completedAt:at,reason:"Approach sequencing hold limit reached"}};
  a={...a,stage:"Hold",holdTurnDeg:0,holdCount:(a.holdCount??0)+1,holdStartedAt:a.lastAt,legStartedAt:a.lastAt};
  stage="Hold";legStartedAt=a.lastAt;
 }
 if(stage==="Hold"){
  const desired=casToTas(200,pose.altitudeFt),speed=pose.groundSpeedKt+clamp(desired-pose.groundSpeedKt,-1.5*dt,1.5*dt),mean=(pose.groundSpeedKt+speed)/2;
  const delta=departureTurnRate(mean,turn.bankDeg)*dt,point=offset(pose,norm(pose.heading+delta/2),mean*dt/3600);
  const nextPose={...pose,...point,heading:norm(pose.heading+delta),groundSpeedKt:speed,iasKt:tasToCas(speed,pose.altitudeFt)};
  const turnDeg=(a.holdTurnDeg??0)+delta,done=turnDeg>=360;
  const c=finalCoordinates(a.runway,nextPose);
  let next={...a,lastAt:at,holdTurnDeg:turnDeg,targetIasKt:200,verticalRateFpm:0,alongNm:c.alongNm,crossNm:c.crossNm,destinationAglFt:pose.altitudeFt-a.fieldFt,stabilized:false,aligned:false};
  if(done){const pattern=choosePattern(a.runway,nextPose,a.fieldFt);next={...next,...pattern,downwindExtensionNm:0,legStartedAt:at,holdTurnDeg:0};}
  if(at-a.startedAt>40*60000||nextPose.altitudeFt-a.fieldFt<1500)next={...next,stage:"Unresolved",completedAt:at,reason:"Sequencing hold exceeded modeled boundary"};
  return {pose:nextPose,approach:next};
 }
 // Early turn at the intermediate fixes; no snapping to them or instant heading changes.
 if(stage!=="Final"&&distance(pose,stageTarget(a,pose))<=approachTurnLead(pose,stageTarget(a,pose),nextCourse(a,stage),turn)){
  stage=stage==="Entry"?"Downwind":stage==="Downwind"?"Base":"Final";legStartedAt=a.lastAt;
 }
 const current={...a,stage},target=stage==="Downwind"?downwindTarget(current,pose):stageTarget(current,pose),coords=finalCoordinates(a.runway,pose);
 const headingTarget=bearing(pose,target),error=departureHeadingError(pose.heading,headingTarget);
 const finalAltitude=a.fieldFt+Math.max(1800,318*Math.max(0,coords.alongNm));
 const targetAltitude=stage==="Final"?finalAltitude:a.fieldFt+(stage==="Entry"?5000:3800);
 // No forced climb merely to capture a profile, and no descent below the terminal floor.
 const altitudeFt=Math.min(pose.altitudeFt,Math.max(targetAltitude,pose.altitudeFt-(stage==="Final"?1200:1800)*dt/60));
 const ias=stage==="Final"?finalSpeedTarget(p.approachIAS,coords.alongNm,pose,targetIas(stage),command):Math.min(targetIas(stage),Number.isFinite(command?.speedIasKt)?Math.max(stage==="Base"?180:190,p.approachIAS+20,command.speedIasKt):Infinity),desired=casToTas(ias,altitudeFt);
 const speed=pose.groundSpeedKt+clamp(desired-pose.groundSpeedKt,-1.5*dt,1.5*dt),mean=(speed+pose.groundSpeedKt)/2;
 const delta=clamp(error,-departureTurnRate(mean,turn.bankDeg)*dt,departureTurnRate(mean,turn.bankDeg)*dt);
 const point=offset(pose,norm(pose.heading+delta/2),mean*dt/3600);
 // Preserve previous airport-relative AGL reference during movement; destination AGL separately reported.
 const ref=Number.isFinite(a.initialPose.aglFt)?a.initialPose.altitudeFt-a.initialPose.aglFt:a.fieldFt;
 const nextPose={...point,heading:norm(pose.heading+delta),groundSpeedKt:speed,iasKt:tasToCas(speed,altitudeFt),altitudeFt,aglFt:Math.max(0,altitudeFt-ref),airborne:true};
 if(!validPose(nextPose)||!Number.isFinite(nextPose.iasKt))throw Error("Invalid Approach computed pose");
 const c=finalCoordinates(a.runway,nextPose),destinationAglFt=altitudeFt-a.fieldFt,glideErrorFt=destinationAglFt-318*c.alongNm;
 const aligned=Math.abs(departureHeadingError(nextPose.heading,a.runway.heading))<=10&&Math.abs(c.crossNm)<=.35;
 const stabilized=aligned&&Math.abs(glideErrorFt)<=500&&nextPose.iasKt>=(Number.isFinite(command?.speedIasKt)?Math.min(160,p.approachIAS-5):160)&&nextPose.iasKt<=195;
 const complete=command?.allowHandoff!==false&&stage==="Final"&&c.alongNm<=APPROACH_TOWER_NM&&c.alongNm>=APPROACH_MIN_INTERCEPT_NM&&stabilized;
 const missed=stage==="Final"&&c.alongNm<APPROACH_MIN_INTERCEPT_NM;
 const timeout=at-legStartedAt>15*60000||at-a.startedAt>40*60000;
 const below=destinationAglFt<1500;
 const failed=!complete&&(missed||timeout||below);
 return {pose:nextPose,approach:{...a,stage:complete?"Complete":failed?"Unresolved":stage,lastAt:at,legStartedAt,targetHeading:headingTarget,targetIasKt:ias,targetAltitudeFt:targetAltitude,verticalRateFpm:(altitudeFt-pose.altitudeFt)*60/dt,destinationAglFt,alongNm:c.alongNm,crossNm:c.crossNm,glideErrorFt,aligned,stabilized,...(complete?{completedAt:at,reason:"Aligned final intercept"}:failed?{completedAt:at,reason:below?"Entry below modeled terminal floor":missed?(command?.allowHandoff===false?"Tower handoff withheld at minimum boundary":"Final intercept not stabilized before minimum boundary"):"Terminal guidance timeout"}:{})}};
}
export function makeLandingHandoff(a,pose,at){
 if(a.stage!=="Complete"||a.completedAt!==at||!a.stabilized||!validPose(pose))throw Error("Invalid landing handoff");
 return {version:1,performanceVersion:pinnedPerformanceVersion(a),status:"Awaiting Tower landing",at,flightKey:a.flightKey,routeId:a.routeId,modelId:a.modelId,actualOff:a.actualOff,pose:{...pose},destinationId:a.destinationId,runway:copy(a.runway),fieldFt:a.fieldFt,alongNm:a.alongNm,crossNm:a.crossNm,destinationAglFt:a.destinationAglFt,upstreamConflict:a.upstreamConflict,sequence:a.sequence?copy(a.sequence):null};
}
