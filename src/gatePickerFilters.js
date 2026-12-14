// UI-only filtering: never edits stand capacity or saved allowlists.
import {getAircraft,planningAircraft} from "./aircraft.js";
import {aircraftCode} from "./standCodes.js";
import {standTypeCompatibility} from "./gatePlanning.js";
export const GATE_CODES=["A","B","C","D","E","F"];
export function gateFilterModels(modelIds=[]){
 return modelIds.length?modelIds.map(getAircraft).filter(Boolean):planningAircraft();
}
export function gateFilterScope(models,code="all",type="all"){
 return models.filter(m=>(code==="all"||aircraftCode(m.wingspanM)===code)&&(type==="all"||m.id===type));
}
export function gateSearchMatches(stand,query=""){
 const q=String(query).toLowerCase().replace(/\s+/g,"");
 return !q||String(stand.label??"").toLowerCase().replace(/\s+/g,"").includes(q);
}
export function routeGateEligibility(profile,airportId,stand,models){
 const connected=stand.parkingVersion===2&&!!stand.position&&!!stand.accessPath?.length;
 if(!connected)return {eligible:false,provisional:false,reason:"Mapped lead-in unavailable"};
 const results=models.map(m=>standTypeCompatibility(profile,airportId,m.id,stand)).filter(r=>r.ok);
 if(!results.length)return {eligible:false,provisional:false,reason:"Not compatible with selected aircraft"};
 const provisional=results.every(r=>r.reason==="provisional capacity");
 return {eligible:true,provisional,reason:provisional?"Capacity unverified":results.length<models.length?"Compatible with some selected types":"Compatible with selected types",compatibleCount:results.length};
}
export function gateFilterRows(stands,profile,airportId,models,query=""){
 return stands.map(s=>({...s,...routeGateEligibility(profile,airportId,s,models),matches:gateSearchMatches(s,query)}));
}
export function toggleFilteredGate(ids,id,rows,limit=2000){
 if(ids.includes(id))return ids.filter(x=>x!==id);
 if(ids.length>=limit||!rows.some(s=>s.id===id&&s.eligible&&s.matches))return ids;
 return [...ids,id];
}
export function addFilteredGates(ids,rows,limit=2000){
 const next=[...new Set([...ids,...rows.filter(s=>s.eligible&&s.matches).map(s=>s.id)])];
 return next.length<=limit?next:ids;
}
