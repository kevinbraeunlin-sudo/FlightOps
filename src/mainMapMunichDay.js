import {createAirportDay,DAY_START,DAY_END,enrichLabDestinations,createAirportLabEnvironment} from "./airportLabScenario.js";
import {getAircraft} from "./aircraft.js";
import {initialPoeStandOccupancy,advancePoeAirportLab} from "./poeAirportLab.js";
import {initLiveProgressiveDayFromOccupancy,liveLabMarkers,liveLabReport} from "./progressiveLiveLab.js";
import {advanceLifecycle} from "./progressiveLifecycle.js";
import {getGroundProfile,turnaroundPrediction} from "./groundTiming.js";
import {MIN} from "./dispatchConstants.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
import {spawnGhost} from "./poeGhostTraffic.js";
import {flightKey} from "./dispatchConstants.js";
// Keep whole tail rotations. Alternate initial outbound and inbound aircraft
// instead of selecting only the first (home-based) fleet entries.
export function selectMunichDayFleet(scenario,count){
 if(!Number.isInteger(count)||count<1||count>100)throw Error("Choose 1–100 aircraft");
 const home=scenario.profile.homebase.id,out=scenario.profile.fleet.filter(t=>t.location.id===home),incoming=scenario.profile.fleet.filter(t=>t.location.id!==home),fleet=[];
 while(fleet.length<count&&(out.length||incoming.length)){
  if(out.length&&fleet.length<count)fleet.push(out.shift());
  if(incoming.length&&fleet.length<count)fleet.push(incoming.shift());
 }
 const ids=new Set(fleet.map(t=>t.id)),routes=scenario.profile.routes.filter(r=>ids.has(scenario.assignments[r.id]));
 return {...scenario,profile:{...scenario.profile,fleet,routes},assignments:Object.fromEntries(routes.map(r=>[r.id,scenario.assignments[r.id]])),carriers:Object.fromEntries(fleet.map(t=>[t.id,scenario.carriers[t.id]]))};
}
// Stress-only schedule: stagger first legs from midnight, then repeat whole
// out-and-back duties with normal modeled turnaround plus a delay allowance.
export function continuousMunichSchedule(base){
 const fleet=base.profile.fleet,routes=[],assignments={};
 for(const [i,a] of fleet.entries()){
  const original=base.profile.routes.filter(r=>base.assignments[r.id]===a.id).sort((a,b)=>a.departure.localeCompare(b.departure));
  const first=original.find(r=>r.origin.id===a.location.id);
  if(!first)throw Error("Missing initial lab duty");
  const back=original.find(r=>r.origin.id===first.destination.id&&r.destination.id===first.origin.id)??{...first,origin:first.destination,destination:first.origin};
  let minute=Math.floor(i*360/fleet.length),leg=0;
  while(minute<1440){
   const template=leg%2?back:first,id=routes.length+1;
   routes.push({...template,id,flightNumber:String(1000+id),departure:String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0"),days:[0],configuredAt:DAY_START-86400000});
   assignments[id]=a.id;
   minute+=Math.ceil(template.blockMinutes+turnaroundPrediction(template.destination.id,[a.modelId],[],base.profile.groundProfiles).minutes+30);
   leg++;
  }
 }
 return {...base,assignments,profile:{...base.profile,fleet:fleet.map(a=>({...a,acquiredAt:DAY_START-6*60*MIN})),routes},continuous:true};
}
// Local, bounded traffic pool. The shared Ghost boundary code drives actual
// Approach/Tower/Ground. No remote airport flight, storage or finance operation.
const copy=x=>JSON.parse(JSON.stringify(x));
export const MUNICH_CHECKPOINT_MS=15*MIN,MUNICH_INJECTION_MS=30000;
function snapshot(s){return {cursor:s.lifecycle.cursor,lifecycle:copy(s.lifecycle),scenario:copy(s.scenario),traffic:copy(s.traffic)};}
export function createMainMapMunichDay(airport,runways,ground,catalog,count){
 if(!Number.isInteger(count)||count<1||count>100)throw Error("Choose 1–100 aircraft");
 const base=createAirportDay(airport,runways,1,"EDDM"),home=base.profile.homebase;
 const seed=base.profile.routes.find(r=>r.origin.id===home.id&&r.destination.icao==="LFPG")??base.profile.routes.find(r=>r.origin.id===home.id);
 // Disabled template provides geographic bearing for the boundary adapter.
 const scenario={...base,continuous:true,mappedAirports:[home],profile:{...base.profile,fleet:[],routes:[{...seed,enabled:false}]},assignments:{},carriers:{}};
 const environment=createAirportLabEnvironment(scenario,runways,ground,{});
 environment.runwayConditions={[airport.id]:"Dry"};
 const lifecycle=initLiveProgressiveDayFromOccupancy(scenario,[],DAY_START,DAY_END);
 const traffic={nextInjectionAt:DAY_START,initialDepartures:0,initialLimit:Math.min(24,Math.max(1,Math.floor(count/3))),arrivals:0,spawned:0,despawned:0,landings:0,completed:0,departures:0,turnarounds:0,attempts:0,lastWait:null};
 const s={scenario,environment,lifecycle,traffic,count,steps:0,lastMs:0,maxMs:0,checkpoints:[]};
 injectMunichTraffic(s);s.initial=snapshot(s);
 return s;
}
const mix=[["DLH","a320neo"],["EWG","a319-100"],["KLM","737-800"],["AFR","a220-300"],["DLH","a321neo"],["SWR","a220-300"],["DLH","a350-900"],["UAE","a380-800"]];
export function linkMunichReturn(scenario,lifecycle,tailId){
 const t=lifecycle.tails.find(x=>x.id===tailId),incoming=lifecycle.records[t?.flightKey];
 if(!incoming||incoming.ghost?.direction!=="arrival"||t.duties.length!==1)throw Error("Invalid local ghost rotation");
 const origin=scenario.profile.homebase,source=scenario.profile.routes.find(r=>r.id===incoming.routeId);
 const routeId=tailId+2000000,scheduled=lifecycle.cursor+(15+Math.ceil(turnaroundPrediction(origin.id,[t.modelId],[],scenario.profile.groundProfiles).minutes))*MIN;
 const route={...source,id:routeId,origin,destination:source.origin,flightNumber:String(2000+tailId-1000000),departure:new Date(scheduled).toISOString().slice(11,16),configuredAt:lifecycle.cursor};
 const row={routeId,number:route.flightNumber,scheduled,originId:origin.id,destinationId:source.origin.id,aircraftId:tailId,status:"planned",estimatedArrival:scheduled+90*MIN,actual:{},ghost:{direction:"departure",spawnAt:lifecycle.cursor,airportId:origin.id,linkedArrivalKey:t.flightKey}};
 scenario.profile={...scenario.profile,routes:[...scenario.profile.routes,route]};scenario.assignments[routeId]=tailId;
 lifecycle.records[flightKey(row)]=row;t.duties.push({...row});
 return row;
}
export function collectMunichRetirements(s){
 const l=s.lifecycle,stats=s.traffic,retired=l.ghostArchive??[];
 if(!retired.length)return;
 const ids=new Set(retired.map(r=>r.aircraftId));
 for(const r of retired){
  const arrival=r.ghost?.linkedArrivalKey?l.records[r.ghost.linkedArrivalKey]:null;
  stats.despawned++;stats.departures+=Number(r.actual.OFF!=null);stats.turnarounds+=Number(!!arrival&&r.actual.OUT!=null);
  if(arrival){stats.landings+=Number(arrival.actual.ON!=null);stats.completed+=Number(arrival.actual.IN!=null);delete l.records[r.ghost.linkedArrivalKey];}
 }
 const removeRoutes=new Set(Object.entries(s.scenario.assignments).filter(([,id])=>ids.has(id)).map(([id])=>Number(id)));
 s.scenario.profile={...s.scenario.profile,fleet:s.scenario.profile.fleet.filter(a=>!ids.has(a.id)),routes:s.scenario.profile.routes.filter(r=>!removeRoutes.has(r.id))};
 for(const id of ids)delete s.scenario.carriers[id];
 for(const id of removeRoutes)delete s.scenario.assignments[id];
 l.ghostArchive=[];
}
export function injectMunichTraffic(s,spawn=spawnGhost){
 const l=s.lifecycle,t=s.traffic,home=s.scenario.profile.homebase;
 if(l.cursor<t.nextInjectionAt||l.cursor>=DAY_END)return;
 t.nextInjectionAt=l.cursor+MUNICH_INJECTION_MS;
 const attempt=direction=>{
  if(l.tails.length>=s.count)return false;
  const [carrier,modelId]=mix[(t.spawned+(direction==="arrival"?1:0))%mix.length];
  const env={...s.environment,wall:l.cursor,winds:{[home.id]:labWind(l.cursor,true,home.icao)}};
  const reason=spawn(l,s.scenario,env,{id:++t.attempts,direction,carrier,modelId,airportId:home.id});
  if(reason){t.lastWait=reason;return false;}
  t.spawned++;t.lastWait=null;
  if(direction==="arrival"){t.arrivals++;linkMunichReturn(s.scenario,l,l.ghostSerial);}else t.initialDepartures++;
  return true;
 };
 if(t.initialDepartures<t.initialLimit&&l.cursor<DAY_START+15*MIN)attempt("departure");
 if((l.cursor-DAY_START)%(2*MUNICH_INJECTION_MS)===0)attempt("arrival");
 if(l.ghostLog?.length>80)l.ghostLog=l.ghostLog.slice(-80);
}
export function rewindMunichDay(s,target){
 if(target>=s.lifecycle.cursor)return s;
 const prior=s.checkpoints.filter(c=>c.cursor<=target).at(-1)??s.initial;
 if(prior.lifecycle){s.lifecycle=copy(prior.lifecycle);s.scenario=copy(prior.scenario);s.traffic=copy(prior.traffic);}else s.lifecycle=prior;
 return s;
}
export function advanceMainMapMunichDay(s,target){
 const at=performance.now();
 target=Math.floor(Math.max(DAY_START,Math.min(DAY_END,target))/LIVE_STEP_MS)*LIVE_STEP_MS;
 rewindMunichDay(s,target);
 const before=s.lifecycle.cursor,boundary=DAY_START+(Math.floor((before-DAY_START)/MUNICH_CHECKPOINT_MS)+1)*MUNICH_CHECKPOINT_MS;
 const end=Math.min(target,before+60000,boundary);
 while(s.lifecycle.cursor<end){
  injectMunichTraffic(s);
  const next=Math.min(end,s.traffic.nextInjectionAt);
  s.lifecycle=advancePoeAirportLab(s.lifecycle,s.scenario,s.environment,next,true);
  collectMunichRetirements(s);
 }
 injectMunichTraffic(s);
 if(s.lifecycle.cursor>before&&(s.lifecycle.cursor-DAY_START)%MUNICH_CHECKPOINT_MS===0){
  s.checkpoints=[...s.checkpoints.filter(c=>c.cursor!==s.lifecycle.cursor),snapshot(s)].sort((a,b)=>a.cursor-b.cursor).slice(-5);
 }
 s.steps+=(s.lifecycle.cursor-before)/1000;s.lastMs=performance.now()-at;s.maxMs=Math.max(s.maxMs,s.lastMs);
 return s;
}
export function mainMapMunichSnapshot(s){
 const l=s.lifecycle,t=s.traffic,report=liveLabReport(l,s.scenario),home=report.airports.find(a=>a.id===s.scenario.profile.homebase.id);
 const markers=liveLabMarkers(l,s.scenario).map(m=>({...m,id:-m.id,ghost:true,icao:getAircraft(m.modelId)?.icao,registration:"GHOST-"+m.id,number:"GHOST "+m.number,route:"Munich local test · "+(m.standLabel??m.phase)}));
 return {markers,cursor:l.cursor,report:{mode:"day",requested:s.count,active:markers.length,moving:markers.filter(m=>m.airborne||m.groundSpeedKt>.1).length,live:l.tails.length,spawned:t.spawned,arrivalSpawns:t.arrivals,despawned:t.despawned,wait:t.lastWait,completed:t.completed+(home?.onBlock??0),departures:t.departures+(home?.departures??0),landings:t.landings+(home?.arrivals??0),turnarounds:t.turnarounds+report.turnaround.departedAgain,holding:report.waiting+report.holding,blocked:report.blocked,runwayIntrusions:report.runwayIntrusions,steps:s.steps,lastMs:s.lastMs,maxMs:s.maxMs,done:l.cursor>=DAY_END,clock:l.cursor>=DAY_END?"24:00:00":new Date(l.cursor).toISOString().slice(11,19),lagSeconds:0}};
}
export {DAY_START,DAY_END};
