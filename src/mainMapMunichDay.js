import {createAirportDay,DAY_START,DAY_END,enrichLabDestinations,createAirportLabEnvironment} from "./airportLabScenario.js";
import {getAircraft} from "./aircraft.js";
import {initialPoeStandOccupancy,advancePoeAirportLab} from "./poeAirportLab.js";
import {initLiveProgressiveDayFromOccupancy,liveLabMarkers,liveLabReport} from "./progressiveLiveLab.js";
import {advanceLifecycle} from "./progressiveLifecycle.js";
import {getGroundProfile,turnaroundPrediction} from "./groundTiming.js";
import {MIN} from "./dispatchConstants.js";
import {LIVE_STEP_MS} from "./liveAircraftGround.js";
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
export function createMainMapMunichDay(airport,runways,ground,catalog,count){
 const scenario=enrichLabDestinations(continuousMunichSchedule(selectMunichDayFleet(createAirportDay(airport,runways,3,"EDDM"),count)),catalog);
 const environment=createAirportLabEnvironment(scenario,runways,ground,catalog);
 environment.runwayConditions={[airport.id]:"Dry"};
 // Complete initial preflight handling before the displayed day begins.
 // No synthetic OUT/OFF/ON/IN events, no aircraft position shortcuts.
 const lead=Math.max(0,...scenario.profile.fleet.map(a=>{const tasks=getGroundProfile(scenario.profile,a.modelId).tasks,board=tasks.find(t=>t.id==="board"),end=Math.max(0,...tasks.map(t=>t.start+t.duration));return board?Math.max(40,end-board.start)+board.start:end;}));
 const from=DAY_START-(Math.ceil(lead)+1)*MIN,occupied=initialPoeStandOccupancy(scenario.profile,from,environment.stands);
 const initial=advanceLifecycle(initLiveProgressiveDayFromOccupancy(scenario,occupied,from,DAY_END),DAY_START);
 return {scenario,environment,lifecycle:initial,initial,checkpoints:[],count,steps:0,lastMs:0,maxMs:0};
}
export const MUNICH_CHECKPOINT_MS=15*MIN;
export function rewindMunichDay(s,target){
 if(target>=s.lifecycle.cursor)return s;
 const prior=s.checkpoints.filter(c=>c.cursor<=target).at(-1)??s.initial;
 s.lifecycle=prior;
 return s;
}
export function advanceMainMapMunichDay(s,target){
 const at=performance.now();
 target=Math.floor(Math.max(DAY_START,Math.min(DAY_END,target))/LIVE_STEP_MS)*LIVE_STEP_MS;
 rewindMunichDay(s,target);
 const before=s.lifecycle.cursor,boundary=DAY_START+(Math.floor((before-DAY_START)/MUNICH_CHECKPOINT_MS)+1)*MUNICH_CHECKPOINT_MS;
 s.lifecycle=advancePoeAirportLab(s.lifecycle,s.scenario,s.environment,Math.min(target,before+60000,boundary),true);
 if(s.lifecycle.cursor>before&&(s.lifecycle.cursor-DAY_START)%MUNICH_CHECKPOINT_MS===0){
  s.checkpoints=[...s.checkpoints.filter(c=>c.cursor!==s.lifecycle.cursor),s.lifecycle].sort((a,b)=>a.cursor-b.cursor).slice(-5);
 }
 s.steps+=(s.lifecycle.cursor-before)/1000;s.lastMs=performance.now()-at;s.maxMs=Math.max(s.maxMs,s.lastMs);
 return s;
}
export function mainMapMunichSnapshot(s){
 const l=s.lifecycle,report=liveLabReport(l,s.scenario),home=report.airports.find(a=>a.id===s.scenario.profile.homebase.id);
 const markers=liveLabMarkers(l,s.scenario).map(m=>({...m,id:-m.id,ghost:true,icao:getAircraft(m.modelId)?.icao,registration:"GHOST-"+m.id,number:"GHOST "+m.number,route:"Munich test day · "+(m.standLabel??m.phase)}));
 return {markers,cursor:l.cursor,report:{mode:"day",requested:s.count,active:markers.length,moving:markers.filter(m=>m.airborne||m.groundSpeedKt>.1).length,scheduled:s.scenario.profile.routes.length,completed:home?.onBlock??0,departures:home?.departures??0,landings:home?.arrivals??0,turnarounds:report.turnaround.departedAgain,holding:report.waiting+report.holding,blocked:report.blocked,runwayIntrusions:report.runwayIntrusions,steps:s.steps,lastMs:s.lastMs,maxMs:s.maxMs,done:l.cursor>=DAY_END,clock:new Date(l.cursor).toISOString().slice(11,19),lagSeconds:0}};
}
export {DAY_START,DAY_END};
