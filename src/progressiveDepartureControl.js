// POE-06 Departure III. Provisional simulation-only local traffic advisory.
// Straight-track forecast, not an actual trajectory/terrain/wake separation guarantee.
import {bearing,distance} from "./runwayPlanning.js";
import {performanceProfile,casToTas} from "./flightPerformance.js";
import {departureTurnProfile} from "./progressiveDeparture.js";
export const DEPARTURE_SEPARATION_NM=3,DEPARTURE_SEPARATION_FT=1000,DEPARTURE_LOOKAHEAD_S=45;
const RAD=Math.PI/180,MIN_HOLD_MS=10000;
const idOrder=(a,b)=>a.offAt-b.offAt||a.id-b.id;
const valid=a=>a.pose?.airborne===true&&[a.pose.lat,a.pose.lng,a.pose.heading,a.pose.groundSpeedKt,a.pose.altitudeFt,a.pose.aglFt].every(Number.isFinite);
function motion(a,cmd,t){
 const p=a.pose,profile=performanceProfile(a.modelId);
 const climb=a.fixed?(a.climbFpm||0):(profile?.climbFpm||0)*(1-.52*Math.max(0,Math.min(1,p.altitudeFt/40000)));
 const ceiling=a.fixed?Infinity:Math.max(p.altitudeFt,Math.min(a.targetAltitudeFt??Infinity,cmd?.levelFt??Infinity));
 const z=Math.min(ceiling,p.altitudeFt+climb*t/60);
 const cap=Number.isFinite(cmd?.speedIasKt)?casToTas(cmd.speedIasKt,p.altitudeFt):Infinity;
 // Do not assume instantaneous deceleration.
 const dv=Math.max(0,p.groundSpeedKt-cap),brakeTime=Math.min(t,dv/1.5);
 const nm=(p.groundSpeedKt*t-0.75*brakeTime*brakeTime-dv*(t-brakeTime))/3600;
 return {x:nm*Math.sin(p.heading*RAD),y:nm*Math.cos(p.heading*RAD),z};
}
export function departureConflict(a,b,ac=null,bc=null){
 const d=distance(a.pose,b.pose);
 // Conservative broad phase for ordinary departure speeds; no far pair can meet within horizon.
 if(d>DEPARTURE_SEPARATION_NM+(a.pose.groundSpeedKt+b.pose.groundSpeedKt+135)*DEPARTURE_LOOKAHEAD_S/3600)return null;
 const theta=bearing(a.pose,b.pose)*RAD,x=d*Math.sin(theta),y=d*Math.cos(theta);
 let first=null,count=0;
 for(let t=0;t<=DEPARTURE_LOOKAHEAD_S;t+=5){
  const u=motion(a,ac,t),v=motion(b,bc,t);
  const h=Math.hypot(x+v.x-u.x,y+v.y-u.y),z=Math.abs(v.z-u.z);
  if(h<DEPARTURE_SEPARATION_NM&&z<DEPARTURE_SEPARATION_FT){first??=t;count++;}
 }
 return first===null?null:{otherId:b.id,firstSeconds:first,samples:count};
}
function assess(a,cmd,leaders){
 const conflicts=leaders.flatMap(b=>{const c=departureConflict(a,b,cmd,b.command);return c?[c]:[];});
 return {conflicts,score:conflicts.reduce((n,c)=>n+c.samples,0)};
}
const same=(a,b)=>(a?.levelFt??null)===(b?.levelFt??null)&&(a?.speedIasKt??null)===(b?.speedIasKt??null);
export function coordinateDepartures(traffic,at){
 const fixed=traffic.filter(a=>a.fixed&&valid(a)).sort(idOrder).map(a=>({...a,command:null}));
 const leaders=[...fixed],results=[];
 for(const a of traffic.filter(a=>!a.fixed&&valid(a)).sort(idOrder)){
  const normal=assess(a,null,leaders),old=a.command;
  const candidates=[null];
  if(a.pose.aglFt>=1500)candidates.push({levelFt:a.pose.altitudeFt});
  const turn=departureTurnProfile(a.modelId);
  if(turn&&a.pose.aglFt>=3000){
   const speedIasKt=turn.turnIasKt-10;candidates.push({speedIasKt},{levelFt:a.pose.altitudeFt,speedIasKt});
  }
  // Existing orders remain eligible; never descend to recover an overshot level.
  if(old&&(old.levelFt==null||old.levelFt>=a.pose.altitudeFt-1e-6))candidates.push({...(old.levelFt!=null?{levelFt:old.levelFt}:{}),...(old.speedIasKt!=null?{speedIasKt:old.speedIasKt}:{})});
  let chosen=null,best=normal;
  for(const cmd of candidates.slice(1)){const v=assess(a,cmd,leaders);if(v.score<best.score){chosen=cmd;best=v;}}
  if(old&&at-old.issuedAt<MIN_HOLD_MS&&(old.levelFt==null||old.levelFt>=a.pose.altitudeFt-1e-6)){
   const v=assess(a,old,leaders);if(v.score<=best.score){chosen=old;best=v;}
  }
  const command=chosen?{...chosen,issuedAt:same(chosen,old)?old.issuedAt:at}:null;
  const result={id:a.id,command,conflicts:best.conflicts,unresolved:best.conflicts.length>0,advisory:command?(command.levelFt!=null&&command.speedIasKt!=null?"Level and speed":command.levelFt!=null?"Level off":"Speed restriction"):best.conflicts.length?"Unresolved prediction":"Clear of predicted conflicts"};
  results.push(result);leaders.push({...a,command});
 }
 return results;
}
export function makeCenterHandoff({tail,record,departure,pose,at,coordination}){
 if(departure.stage!=="Complete"||!pose?.airborne||record.actual.OFF==null||departure.completedAt!==at)throw Error("Invalid Center handoff boundary");
 return {version:1,status:"Awaiting Center",at,tailId:tail.id,modelId:tail.modelId,flightKey:tail.flightKey,routeId:record.routeId,pose:{...pose},destination:departure.destination?{...departure.destination}:null,actualOff:record.actual.OFF,reason:departure.completionReason,coordinationUnresolved:!!coordination?.unresolved,flightPlan:record.flightPlan?JSON.parse(JSON.stringify(record.flightPlan)):null,waypointProgress:departure.waypointProgress?JSON.parse(JSON.stringify(departure.waypointProgress)):null,departureLegsPending:!!departure.waypointProgress?.legs.slice(departure.waypointProgress.nextIndex).some(l=>l.phase==="departure")};
}
