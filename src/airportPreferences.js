import {getAircraft} from "./aircraft.js";
const osmId=x=>typeof x==="string"&&/^(?:node|way)\/[1-9][0-9]{0,15}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
export function taxiPreferenceKey(route){return [route.direction,route.modelId||"*",route.standId,route.runwayId,route.runwayNodeId,route.runwayEnd||""].join("|");}
export function validateTaxiPreference(r,fleet=[]){
 if(!r||!["arrival","departure"].includes(r.direction)||!osmId(r.standId)||!osmId(r.runwayId)||!positive(r.runwayNodeId)||!Array.isArray(r.wayIds)||r.wayIds.length>12||r.wayIds.some(id=>!osmId(id))||new Set(r.wayIds).size!==r.wayIds.length||!Number.isFinite(r.speedKt)||r.speedKt<20||r.speedKt>25)throw Error("Invalid taxi preference");
 const modelId=r.modelId??null;
 if(modelId!==null&&(!getAircraft(modelId)?.marketEligible||!fleet.some(a=>a.modelId===modelId)))throw Error("Taxi preference type must be owned");
 const runwayEnd=r.runwayEnd??"";
 if(typeof runwayEnd!=="string"||runwayEnd!==""&&!/^(?:0[1-9]|[12][0-9]|3[0-6])[LCR]?$/.test(runwayEnd))throw Error("Invalid runway direction label");
 return {direction:r.direction,modelId,standId:r.standId,runwayId:r.runwayId,runwayNodeId:r.runwayNodeId,runwayEnd,wayIds:[...r.wayIds],speedKt:r.speedKt};
}
export function validateAirportPreferences(value,fleet=[]){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>1000)throw Error("Invalid airport preferences");
 const airports=new Set();
 return value.map(p=>{
 if(!p||!positive(p.airportId)||airports.has(p.airportId)||!Array.isArray(p.stands)||p.stands.length>200||!Array.isArray(p.taxiRoutes)||p.taxiRoutes.length>100)throw Error("Invalid airport preference record");
 airports.add(p.airportId);const standIds=new Set(),routes=new Set();
 const stands=p.stands.map(s=>{if(!s||!osmId(s.featureId)||standIds.has(s.featureId)||typeof s.label!=="string"||s.label.length>160)throw Error("Invalid stand preference");standIds.add(s.featureId);return {featureId:s.featureId,label:s.label};});
 const taxiRoutes=p.taxiRoutes.map(r=>{const v=validateTaxiPreference(r,fleet),key=taxiPreferenceKey(v);if(routes.has(key))throw Error("Duplicate taxi preference");routes.add(key);return v;});
 return {airportId:p.airportId,stands,taxiRoutes};
 });
}
export function airportPreference(profile,airportId){return (profile?.airportPreferences||[]).find(p=>p.airportId===airportId)||{airportId,stands:[],taxiRoutes:[]};}
export function changeAirportPreference(profile,action){
 if(!positive(action.airportId))throw Error("Invalid airport ID");
 const list=validateAirportPreferences(profile.airportPreferences,profile.fleet),p=airportPreference({airportPreferences:list},action.airportId);
 let next={...p};
 if(action.type==="togglePreferredStand"){const id=action.featureId;if(!osmId(id)||typeof action.label!=="string"||action.label.length>160)throw Error("Invalid parking stand");next.stands=p.stands.some(s=>s.featureId===id)?p.stands.filter(s=>s.featureId!==id):[...p.stands,{featureId:id,label:action.label}];}
 else if(action.type==="saveTaxiPreference"){const route=validateTaxiPreference(action.route,profile.fleet),key=taxiPreferenceKey(route);next.taxiRoutes=[...p.taxiRoutes.filter(r=>taxiPreferenceKey(r)!==key),route];}
 else if(action.type==="removeTaxiPreference"){if(action.confirmed!==true)throw Error("Confirm removal");next.taxiRoutes=p.taxiRoutes.filter(r=>taxiPreferenceKey(r)!==action.key);}
 else throw Error("Unknown airport preference action");
 return {...profile,airportPreferences:validateAirportPreferences([...list.filter(x=>x.airportId!==p.airportId),...((next.stands.length||next.taxiRoutes.length)?[next]:[])],profile.fleet)};
}
