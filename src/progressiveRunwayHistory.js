import {runwayHistoryRecordClosed} from "./flightHistoryArchive.js";
// Private live-batch index. Historical records remain in the full save.
// Only unreferenced, completed and demonstrably runway-clear records can be
// summarized; unexpected or legacy shapes use the original dynamic scan.
import {flightKey} from "./dispatchConstants.js";
import {wakeCategory,wakeSeconds} from "./wakeSeparation.js";
import {towerWakeUntil, towerOwners} from "./progressiveTower.js";
import {arrivalWakeUntil} from "./progressiveArrivalWindow.js";
import {landingOwners,landingClearance} from "./progressiveLanding.js";

function add(table,airport,key,category,at){
 let runways=table.get(airport);if(!runways)table.set(airport,runways=new Map());
 let categories=runways.get(key);if(!categories)runways.set(key,categories=new Map());
 categories.set(category,Math.max(categories.get(category)??-Infinity,at));
}
function until(table,airport,key,modelId){
 let result=0;
 for(const [leader,at] of table.get(airport)?.get(key)??[])
  result=Math.max(result,at+1000*wakeSeconds(leader,wakeCategory(modelId)));
 return result;
}
export function createRunwayRecordIndex(initial){
 const protectedKeys=new Set(),dynamicKeys=[],departures=new Map(),arrivals=new Map();
 for(const t of initial.tails??[]){
  protectedKeys.add(t.flightKey);protectedKeys.add(t.arrivalServiceKey);
  for(const duty of (t.duties??[]).slice(t.nextIndex??0))protectedKeys.add(flightKey(duty));
 }
 for(const e of initial.queue??[])protectedKeys.add(e.key);
 for(const [key,r] of Object.entries(initial.records)){
  if(protectedKeys.has(key)||!runwayHistoryRecordClosed(r)){dynamicKeys.push(key);continue;}
  const z=r.groundPreview?.tower,l=r.groundPreview?.landing;
  if(z&&Number.isFinite(z.offAt)){
   const category=wakeCategory(z.plan.modelId);
   add(departures,z.plan.airportId??r.originId,z.plan.key,category,z.offAt);
   add(departures,null,z.plan.key,category,z.offAt);
  }
  if(l&&r.actual.ON!=null)add(arrivals,l.plan.airportId,l.plan.key,wakeCategory(l.modelId),r.actual.ON);
 }
 // This batch only advances existing duties; ghost insertion/plan append
 // occurs outside it. Read current objects by key after lifecycle replacement,
 // ignore retired ghosts, and never cache a live owner's geometry.
 const dynamic=state=>dynamicKeys.flatMap(key=>state.records[key]?[state.records[key]]:[]);
 return {
  tower:(s,airportId=null)=>towerOwners(s,airportId,dynamic(s)),
  landing:(s,airportId=null,origin=null)=>landingOwners(s,airportId,origin,dynamic(s)),
  clearance:(s,plan,id,pose,owners,vehicles=[],origin=null)=>landingClearance(s,plan,id,pose,owners,vehicles,origin,dynamic(s)),
  departureWake:(s,plan,modelId)=>Math.max(towerWakeUntil(s,plan,modelId,dynamic(s)),until(departures,plan.airportId??null,plan.key,modelId)),
  arrivalWake:(s,airportId,plan,modelId)=>Math.max(arrivalWakeUntil(s,airportId,plan,modelId,dynamic(s)),until(arrivals,airportId,plan.key,modelId)),
  dynamicCount:dynamicKeys.length
 };
}
