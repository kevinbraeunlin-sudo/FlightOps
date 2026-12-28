import {AIRPORT_ADMISSION_REGISTRY} from "./airportAdmissionRegistry.js";
const code=a=>String(a?.icao||a?.ident||a?.gps||"").toUpperCase();
const hash=/^[a-f0-9]{40,64}$/;
export function createAirportAdmission(registry){
 if(registry?.schema!==1||typeof registry.revision!=="string"||!Array.isArray(registry.airports))throw Error("Invalid airport admission registry");
 const ids=new Map(),codes=new Set();
 for(const entry of registry.airports){
  if(entry.status!=="admitted"||!Number.isSafeInteger(entry.airportId)||entry.airportId<=0||!/^[A-Z][A-Z0-9]{3}$/.test(entry.icao)||!hash.test(entry.sourceSha)||!hash.test(entry.packageSha)||!entry.evidence||entry.ownerAccepted!==true||!Array.isArray(entry.combinations)||!entry.combinations.length||ids.has(entry.airportId)||codes.has(entry.icao))throw Error("Invalid operational airport admission");
  const pairs=new Set();
  for(const p of entry.combinations){
   if(!p.modelId||!p.standId||!p.runwayEnd||!["arrival","departure"].includes(p.direction))throw Error("Invalid operational airport combination");
   const key=JSON.stringify([p.modelId,p.standId,p.runwayEnd,p.direction]);if(pairs.has(key))throw Error("Duplicate airport combination");pairs.add(key);
  }
  ids.set(entry.airportId,entry);codes.add(entry.icao);
 }
 if(registry.routePairs!=null&&(!Array.isArray(registry.routePairs)||new Set(registry.routePairs).size!==registry.routePairs.length||registry.routePairs.some(p=>typeof p!=="string"||p.split(":").length!==2||p.split(":")[0]>=p.split(":")[1]||!p.split(":").every(c=>codes.has(c)))))throw Error("Invalid admitted route pairs");
 const routePairs=registry.routePairs==null?null:new Set(registry.routePairs);
 const entryFor=a=>{const e=ids.get(a?.id);return e?.icao===code(a)?e:null;};
 const isAdmitted=a=>!!entryFor(a);
 const supports=(a,modelId,direction)=>!!entryFor(a)?.combinations.some(p=>p.modelId===modelId&&p.direction===direction);
 const allowsCombination=(a,modelId,standId,runwayEnd,direction)=>!!entryFor(a)?.combinations.some(p=>p.modelId===modelId&&p.standId===standId&&p.runwayEnd===runwayEnd&&p.direction===direction);
 function requireAirport(a){if(!isAdmitted(a))throw Error((code(a)||"Airport")+": operational admission pending");}
 function requireRoute(origin,destination,models=[]){requireAirport(origin);requireAirport(destination);if(routePairs&&!routePairs.has([code(origin),code(destination)].sort().join(":")))throw Error(code(origin)+"–"+code(destination)+": native route pair not admitted");for(const m of models){if(!supports(origin,m,"departure")||!supports(destination,m,"arrival"))throw Error(code(origin)+"–"+code(destination)+": "+m+" not admitted for this direction");}}
 return {entryFor,isAdmitted,supports,allowsCombination,requireAirport,requireRoute};
}
export const airportAdmission=createAirportAdmission(AIRPORT_ADMISSION_REGISTRY);
export function admittedAirportIndex(index,admission=airportAdmission){
 const entries=index.entries.filter(e=>admission.isAdmitted(e.a));
 return {...index,entries,byId:new Map(entries.map(e=>[e.a.id,e.a]))};
}
// Existing schedules are preserved as compatibility data. A disabled existing
// schedule may remain disabled or be disabled; no new/expanded operations may
// bypass admission. Existing runtime history is never modified here.
export function assertAirportPlayerAction(state,action,admission=airportAdmission){
 const p=state?.airlineProfile,route=(r)=>admission.requireRoute(r?.origin,r?.destination,r?.modelIds??[]);
 const checkSchedule=r=>{
  const old=p?.routes?.find(x=>x.id===r?.id);
  if(old&&r.enabled===false&&old.origin.id===r.origin?.id&&old.destination.id===r.destination?.id&&Array.isArray(r.modelIds)&&r.modelIds.every(m=>old.modelIds.includes(m)))return;
  route(r);
 };
 switch(action.type){
  case "selectDraftHomebase":case "setHomebase":admission.requireAirport(action.homebase);break;
  case "foundAirline":case "foundPoeAirline":if(state?.airlineDraft?.homebase)admission.requireAirport(state.airlineDraft.homebase);break;
  case "openRoute":admission.requireRoute(action.origin,action.destination);break;
  case "saveSchedule":checkSchedule(action.route);if(action.returnRoute)checkSchedule(action.returnRoute);break;
  case "saveGuidedWeek":{const models=[...new Set((action.rows??[]).map(r=>r.modelId))];admission.requireRoute(action.hub,action.spoke,models);admission.requireRoute(action.spoke,action.hub,models);break;}
  case "addTypeToRoutes":if(action.mode!=="remove"){for(const r of p?.routes??[]){const key=[r.origin.id,r.destination.id].sort((a,b)=>a-b).join(":");if(action.routeKeys?.includes(key))admission.requireRoute(r.origin,r.destination,[action.modelId]);}}break;
 }
 return action;
}
