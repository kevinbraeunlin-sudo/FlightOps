import {createAirportDay,DAY_START,DAY_END,enrichLabDestinations,createAirportLabEnvironment} from "./airportLabScenario.js";
import {getAircraft} from "./aircraft.js";
import {initPoeAirportLab,advancePoeAirportLab} from "./poeAirportLab.js";
import {liveLabMarkers,liveLabReport} from "./progressiveLiveLab.js";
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
export function createMainMapMunichDay(airport,runways,ground,catalog,count){
 const scenario=enrichLabDestinations(selectMunichDayFleet(createAirportDay(airport,runways,3,"EDDM"),count),catalog);
 const environment=createAirportLabEnvironment(scenario,runways,ground,catalog);
 environment.runwayConditions={[airport.id]:"Dry"};
 return {scenario,environment,lifecycle:initPoeAirportLab(scenario,environment),count,steps:0,lastMs:0,maxMs:0};
}
export function advanceMainMapMunichDay(s,target){
 const at=performance.now(),before=s.lifecycle.cursor;
 s.lifecycle=advancePoeAirportLab(s.lifecycle,s.scenario,s.environment,Math.min(DAY_END,target,before+15000),true);
 s.steps+=(s.lifecycle.cursor-before)/1000;s.lastMs=performance.now()-at;s.maxMs=Math.max(s.maxMs,s.lastMs);
 return s;
}
export function mainMapMunichSnapshot(s){
 const l=s.lifecycle,report=liveLabReport(l,s.scenario),home=report.airports.find(a=>a.id===s.scenario.profile.homebase.id);
 const markers=liveLabMarkers(l,s.scenario).map(m=>({...m,id:-m.id,ghost:true,icao:getAircraft(m.modelId)?.icao,registration:"GHOST-"+m.id,number:"GHOST "+m.number,route:"Munich test day · "+(m.standLabel??m.phase)}));
 return {markers,cursor:l.cursor,report:{mode:"day",requested:s.count,active:markers.length,completed:home?.onBlock??0,departures:home?.departures??0,landings:home?.arrivals??0,turnarounds:report.turnaround.departedAgain,holding:report.waiting+report.holding,blocked:report.blocked,runwayIntrusions:report.runwayIntrusions,steps:s.steps,lastMs:s.lastMs,maxMs:s.maxMs,done:l.cursor>=DAY_END,clock:new Date(l.cursor).toISOString().slice(11,19),lagSeconds:0}};
}
export {DAY_START,DAY_END};
