import {validateOperatingRule,validateOperatingRules,validateOperatingConfiguration,validateOperatingConfigurations} from "./airportOperatingProfiles.js";
import {getAircraft} from "./aircraft.js";
const osmId=x=>typeof x==="string"&&/^(?:node|way)\/[1-9][0-9]{0,15}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
export function taxiPreferenceKey(route){return (route.routeId!=null?"flight:"+route.routeId+"|":"")+airportTaxiKey(route);}
function airportTaxiKey(route){if(route.routeMode==="network")return [route.direction,route.modelId||"*","network",route.runwayId||"*",route.runwayEnd||""].join("|");return [route.direction,route.modelId||"*",route.routeMode==="partial"?"handoff:"+route.handoffWayId+":"+route.handoffNodeId:route.standId,route.runwayId,route.runwayNodeId,route.runwayEnd||""].join("|");}
export function validateTaxiPreference(r,fleet=[]){
 const partial=r?.routeMode==="partial",routeId=r?.routeId??null;
 if(routeId!==null&&!positive(routeId))throw Error("Invalid taxi preference flight ID");
 const scope=routeId!==null?{routeId}:{};
 if(r?.routeMode==="network"){
  const modelId=r.modelId??null,runwayId=r.runwayId||"",runwayEnd=r.runwayEnd||"";
  if(!["arrival","departure"].includes(r.direction)||runwayId&&!osmId(runwayId)||runwayEnd&&(!runwayId||!/^(?:0[1-9]|[12][0-9]|3[0-6])[LCR]?$/.test(runwayEnd))||!Array.isArray(r.wayIds)||!r.wayIds.length||r.wayIds.length>2000||r.wayIds.some(id=>!osmId(id))||new Set(r.wayIds).size!==r.wayIds.length||!Number.isFinite(r.speedKt)||r.speedKt<20||r.speedKt>25)throw Error("Invalid preferred taxiway network");
  if(modelId!==null&&(!getAircraft(modelId)?.marketEligible||routeId!==null&&!fleet.some(a=>a.modelId===modelId)))throw Error("Invalid taxi preference type or unowned flight-specific type");
  return {...scope,routeMode:"network",direction:r.direction,modelId,standId:"",runwayId,runwayNodeId:null,runwayEnd,wayIds:[...r.wayIds],speedKt:r.speedKt};
 }
 if(!r||!["arrival","departure"].includes(r.direction)||![undefined,null,"full","partial"].includes(r.routeMode)||(partial?(r.direction!=="arrival"||!osmId(r.handoffWayId)||!positive(r.handoffNodeId)||r.handoffNodeId===r.runwayNodeId):!osmId(r.standId))||!osmId(r.runwayId)||!positive(r.runwayNodeId)||!Array.isArray(r.wayIds)||r.wayIds.length>12||r.wayIds.some(id=>!osmId(id))||new Set(r.wayIds).size!==r.wayIds.length||!Number.isFinite(r.speedKt)||r.speedKt<20||r.speedKt>25)throw Error("Invalid taxi preference");
 const modelId=r.modelId??null;
 if(modelId!==null&&(!getAircraft(modelId)?.marketEligible||routeId!==null&&!fleet.some(a=>a.modelId===modelId)))throw Error("Invalid taxi preference type or unowned flight-specific type");
 const runwayEnd=r.runwayEnd??"";
 if(typeof runwayEnd!=="string"||runwayEnd!==""&&!/^(?:0[1-9]|[12][0-9]|3[0-6])[LCR]?$/.test(runwayEnd))throw Error("Invalid runway direction label");
 if(partial&&r.wayIds.at(-1)!==r.handoffWayId)throw Error("Handoff taxiway must be the final preferred taxiway");
 return {...scope,direction:r.direction,modelId,standId:partial?"":r.standId,runwayId:r.runwayId,runwayNodeId:r.runwayNodeId,runwayEnd,wayIds:[...r.wayIds],speedKt:r.speedKt,...(partial?{routeMode:"partial",handoffWayId:r.handoffWayId,handoffNodeId:r.handoffNodeId}:{})};
}
export function validateStandDeparture(s){
 if(!s||!osmId(s.featureId)||!["auto","pushback","rollout"].includes(s.mode)||!Array.isArray(s.directions)||s.directions.length>36)throw Error("Invalid stand departure configuration");
 const seen=new Set(),directions=s.directions.map(d=>{if(!d||!/^(?:0[1-9]|[12][0-9]|3[0-6])[LCR]?$/.test(d.runwayEnd)||!["left","right"].includes(d.side)||seen.has(d.runwayEnd))throw Error("Invalid pushback direction");seen.add(d.runwayEnd);return {runwayEnd:d.runwayEnd,side:d.side};});
 return {featureId:s.featureId,mode:s.mode,directions};
}
export function standDeparturePreference(profile,airportId,featureId){
 return airportPreference(profile,airportId).standDepartures?.find(s=>s.featureId===featureId)||{featureId,mode:"auto",directions:[]};
}
export function validateGateProfile(p){
 const name=typeof p?.name==="string"?p.name.trim():"";
 if(!name||name.length>60||!Array.isArray(p.standIds)||!p.standIds.length||p.standIds.length>2000||p.standIds.some(id=>!osmId(id))||new Set(p.standIds).size!==p.standIds.length)throw Error("Invalid gate profile");
 return {name,standIds:[...p.standIds]};
}
export function validateAircraftGateRule(rule){
 if(!rule||!getAircraft(rule.modelId)?.marketEligible||!Array.isArray(rule.standIds)||rule.standIds.length>2000||rule.standIds.some(id=>!osmId(id))||new Set(rule.standIds).size!==rule.standIds.length)throw Error("Invalid aircraft gate rule");
 return {modelId:rule.modelId,standIds:[...rule.standIds]};
}
export function aircraftGateRule(profile,airportId,modelId){return airportPreference(profile,airportId).aircraftGateRules?.find(r=>r.modelId===modelId)||null;}
export function aircraftStandAllowed(profile,airportId,modelId,standId){const rule=aircraftGateRule(profile,airportId,modelId);return !rule||rule.standIds.includes(standId);}
export function routeArrivalGateRestricted(profile,airportId,routeId){
 const route=(profile?.routes||[]).find(r=>r.id===routeId);
 return route?.destination?.id===airportId&&route.arrivalGateRestricted===true;
}
export function gateProfileStands(profile,airportId,routeId,direction){
 if(routeId==null)return [];
 const route=(profile?.routes||[]).find(r=>r.id===routeId);
 if(!route||(direction==="arrival"?route.destination.id:route.origin.id)!==airportId)return [];
 const selected=direction==="arrival"?route.arrivalStandIds:route.departureStandIds;
 if(selected?.length)return selected;
 const name=direction==="arrival"?route.arrivalGateProfile:route.departureGateProfile;
 return airportPreference(profile,airportId).gateProfiles?.find(p=>p.name===name)?.standIds||[];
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
 const standPolicy=p.standPolicy??"auto";if(!["auto","all","manual"].includes(standPolicy))throw Error("Invalid stand policy");
 const excluded=p.excluded??[];if(!Array.isArray(excluded)||excluded.length>18000||excluded.some(id=>!osmId(id))||new Set(excluded).size!==excluded.length)throw Error("Invalid excluded stands");
 const raw=p.standDepartures??[];if(!Array.isArray(raw)||raw.length>18000)throw Error("Invalid stand departure list");const standDepartures=raw.map(validateStandDeparture);if(new Set(standDepartures.map(s=>s.featureId)).size!==standDepartures.length)throw Error("Duplicate stand departure");
 const codeRules=p.standCodes??[];if(!Array.isArray(codeRules)||codeRules.length>18000||codeRules.some(r=>!r||!osmId(r.featureId)||!/^[A-F]$/.test(r.code))||new Set(codeRules.map(r=>r.featureId)).size!==codeRules.length)throw Error("Invalid local stand codes");
 const rawAircraftRules=p.aircraftGateRules??[];if(!Array.isArray(rawAircraftRules)||rawAircraftRules.length>100)throw Error("Invalid aircraft gate rules");
 const aircraftGateRules=rawAircraftRules.map(validateAircraftGateRule);if(new Set(aircraftGateRules.map(r=>r.modelId)).size!==aircraftGateRules.length)throw Error("Duplicate aircraft gate rule");
 const rawGroups=p.gateProfiles??[];if(!Array.isArray(rawGroups)||rawGroups.length>50)throw Error("Invalid gate profiles");const gateProfiles=rawGroups.map(validateGateProfile);if(new Set(gateProfiles.map(g=>g.name)).size!==gateProfiles.length)throw Error("Duplicate gate profile");
 const operatingRules=validateOperatingRules(p.operatingRules),operatingConfigurations=validateOperatingConfigurations(p.operatingConfigurations);
 return {airportId:p.airportId,stands,taxiRoutes,...(aircraftGateRules.length?{aircraftGateRules}:{}),...(operatingRules.length?{operatingRules}:{}),...(operatingConfigurations.length?{operatingConfigurations}:{}),...(gateProfiles.length?{gateProfiles}:{}),...(codeRules.length?{standCodes:codeRules.map(r=>({featureId:r.featureId,code:r.code}))}:{}),...(standDepartures.length?{standDepartures}:{}),...(standPolicy!=="auto"?{standPolicy}:{}),...(excluded.length?{excluded:[...excluded]}:{})};
 });
}
export function airportPreference(profile,airportId){return (profile?.airportPreferences||[]).find(p=>p.airportId===airportId)||{airportId,stands:[],taxiRoutes:[]};}
export function effectiveStandPolicy(profile,airportId,p=airportPreference(profile,airportId)){return p.standPolicy&&p.standPolicy!=="auto"?p.standPolicy:profile?.homebase?.id===airportId?"all":"manual";}
 export function isPreferredStand(profile,airportId,featureId,p=airportPreference(profile,airportId)){return effectiveStandPolicy(profile,airportId,p)==="all"?!(p.excluded||[]).includes(featureId):p.stands.some(s=>s.featureId===featureId);}
 export function changeAirportPreference(profile,action){
 if(!positive(action.airportId))throw Error("Invalid airport ID");
 const list=validateAirportPreferences(profile.airportPreferences,profile.fleet),p=airportPreference({airportPreferences:list},action.airportId);
 let next={...p};
 if(action.type==="setStandPolicy"){if(!["auto","all","manual"].includes(action.policy))throw Error("Invalid stand policy");next.standPolicy=action.policy;}
 else if(action.type==="toggleStandExclusion"){if(!osmId(action.featureId))throw Error("Invalid stand");const excluded=p.excluded||[];next.excluded=excluded.includes(action.featureId)?excluded.filter(id=>id!==action.featureId):[...excluded,action.featureId];}
 else if(action.type==="togglePreferredStand"){const id=action.featureId;if(!osmId(id)||typeof action.label!=="string"||action.label.length>160)throw Error("Invalid parking stand");next.stands=p.stands.some(s=>s.featureId===id)?p.stands.filter(s=>s.featureId!==id):[...p.stands,{featureId:id,label:action.label}];}
 else if(action.type==="setStandCode"){if(!osmId(action.featureId)||action.code!==null&&!/^[A-F]$/.test(action.code))throw Error("Invalid stand code");next.standCodes=[...(p.standCodes||[]).filter(s=>s.featureId!==action.featureId),...(action.code?[{featureId:action.featureId,code:action.code}]:[])];}
 else if(action.type==="saveStandDeparture"){const v=validateStandDeparture(action.config);next.standDepartures=[...(p.standDepartures||[]).filter(s=>s.featureId!==v.featureId),...(v.mode==="auto"&&!v.directions.length?[]:[v])];}
 else if(action.type==="saveOperatingConfiguration"){const config=validateOperatingConfiguration(action.config);next.operatingConfigurations=[...(p.operatingConfigurations||[]).filter(c=>c.flow!==config.flow),config];}
 else if(action.type==="removeOperatingConfiguration"){if(action.confirmed!==true)throw Error("Confirm removal");if((p.operatingRules||[]).some(r=>r.flow===action.flow))throw Error("Remove taxi profiles for this flow first");next.operatingConfigurations=(p.operatingConfigurations||[]).filter(c=>c.flow!==action.flow);}
 else if(action.type==="saveOperatingRule"){const rule=validateOperatingRule(action.rule);const config=(p.operatingConfigurations||[]).find(c=>c.flow===rule.flow);if(!config?.runways.some(r=>r.end===rule.runwayEnd&&r[rule.direction]))throw Error("Enable this runway and operation in the parent configuration first");if(rule.modelIds.some(id=>!getAircraft(id)?.marketEligible))throw Error("Invalid aircraft type");const original=action.originalName;if((p.operatingRules||[]).some(x=>x.name===rule.name&&x.name!==original))throw Error("Operating profile name already exists");next.operatingRules=[...(p.operatingRules||[]).filter(x=>x.name!==original),rule];}
 else if(action.type==="removeOperatingRule"){if(action.confirmed!==true)throw Error("Confirm removal");next.operatingRules=(p.operatingRules||[]).filter(x=>x.name!==action.name);}
 else if(action.type==="saveAircraftGateRules"){
  if(!Array.isArray(action.modelIds)||!action.modelIds.length||action.modelIds.length>100||new Set(action.modelIds).size!==action.modelIds.length||action.modelIds.some(id=>!getAircraft(id)?.marketEligible))throw Error("Invalid aircraft types");
  const rules=action.standIds===null?[]:action.modelIds.map(modelId=>validateAircraftGateRule({modelId,standIds:action.standIds}));
  next.aircraftGateRules=[...(p.aircraftGateRules||[]).filter(r=>!action.modelIds.includes(r.modelId)),...rules];
 }
 else if(action.type==="saveGateProfile"){const group=validateGateProfile(action.group);next.gateProfiles=[...(p.gateProfiles||[]).filter(g=>g.name!==group.name),group];}
 else if(action.type==="removeGateProfile"){if(action.confirmed!==true)throw Error("Confirm removal");if((profile.routes||[]).some(r=>r.origin.id===p.airportId&&r.departureGateProfile===action.name||r.destination.id===p.airportId&&r.arrivalGateProfile===action.name))throw Error("Remove flight assignments first");next.gateProfiles=(p.gateProfiles||[]).filter(g=>g.name!==action.name);}
 else if(action.type==="saveTaxiPreference"){const route=validateTaxiPreference(action.route,profile.fleet),key=taxiPreferenceKey(route);if(route.routeId!=null){const flight=(profile.routes||[]).find(r=>r.id===route.routeId);if(!flight||(route.direction==="arrival"?flight.destination.id:flight.origin.id)!==p.airportId||route.modelId&&!flight.modelIds.includes(route.modelId))throw Error("Taxi preference does not match the flight, airport or aircraft type");}next.taxiRoutes=[...p.taxiRoutes.filter(r=>taxiPreferenceKey(r)!==key),route];}
 else if(action.type==="removeTaxiPreference"){if(action.confirmed!==true)throw Error("Confirm removal");next.taxiRoutes=p.taxiRoutes.filter(r=>taxiPreferenceKey(r)!==action.key);}
 else throw Error("Unknown airport preference action");
 return {...profile,airportPreferences:validateAirportPreferences([...list.filter(x=>x.airportId!==p.airportId),...((next.stands.length||next.taxiRoutes.length||next.gateProfiles?.length||next.aircraftGateRules?.length||next.operatingRules?.length||next.operatingConfigurations?.length||next.excluded?.length||next.standDepartures?.length||next.standCodes?.length||next.standPolicy&&next.standPolicy!=="auto")?[next]:[])],profile.fleet)};
}

// Reusable airport settings are device-wide. Flight-scoped rules must never
// cross airline boundaries: numeric schedule IDs can be reused by new airlines.
const hasReusableSettings=p=>p.stands.length||p.taxiRoutes.length||p.operatingRules?.length||p.operatingConfigurations?.length||p.gateProfiles?.length||p.aircraftGateRules?.length||p.standCodes?.length||p.standDepartures?.length||p.excluded?.length||p.standPolicy&&p.standPolicy!=="auto";
export function sharedAirportPreferences(preferences){
 return (preferences||[]).map(p=>({...p,taxiRoutes:p.taxiRoutes.filter(t=>t.routeId==null)})).filter(hasReusableSettings);
}
export function attachSharedAirportPreferences(profile,library){
 if(!profile)return null;
 const records=new Map(library.map(p=>[p.airportId,{...p,taxiRoutes:[...p.taxiRoutes]}]));
 for(const p of profile.airportPreferences||[]){
  const local=p.taxiRoutes.filter(t=>t.routeId!=null);if(!local.length)continue;
  const shared=records.get(p.airportId)||{airportId:p.airportId,stands:[],taxiRoutes:[]};
  records.set(p.airportId,{...shared,taxiRoutes:[...shared.taxiRoutes,...local]});
 }
 return {...profile,airportPreferences:[...records.values()]};
}
export function migrateAirportLibrary(state){
 // Missing field identifies old saves. An explicitly empty library is authoritative.
 const library=state.airportLibrary??sharedAirportPreferences(state.airlineProfile?.airportPreferences);
 return {...state,airportLibrary:library,airlineProfile:attachSharedAirportPreferences(state.airlineProfile,library)};
}
export function mergeAirportLibraries(local,incoming){
 // Keep existing device configurations at an airport; bring in airports not yet configured.
 const known=new Set(local.map(p=>p.airportId));
 return [...local,...incoming.filter(p=>!known.has(p.airportId))];
}
