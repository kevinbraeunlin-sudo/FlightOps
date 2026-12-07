import {getAircraft} from "./aircraft.js";
import {validateProgrammedSegment,validateProgrammedVariants,programmedVariants} from "./programmedTaxi.js";
// FlightOps simulator airport flow rules; not real-world airport authorization.
const osmWay=id=>typeof id==="string"&&/^way\/[1-9][0-9]{0,15}$/.test(id);
const osmStand=id=>typeof id==="string"&&/^(node|way)\/[1-9][0-9]{0,15}$/.test(id);
const runwayEnd=id=>typeof id==="string"&&/^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(id);
const flowCode=id=>typeof id==="string"&&/^(0[1-9]|[12][0-9]|3[0-6])$/.test(id);
const delta=(a,b)=>Math.abs(((a-b+540)%360)-180);
// The airport catalogue is scoped by airport ID, unlike the rectangular OSM package.
export function configurationRunwayEnds(runways){
 return [...new Set((Array.isArray(runways)?runways:[]).filter(r=>r&&!r.closed).flatMap(r=>[r.le,r.he]).filter(runwayEnd))].sort();
}
export function configurationName(config){return config?.name||((config?.flow||"")+" Operations");}
export function validateOperatingConfiguration(raw){
 if(!flowCode(raw?.flow)||!Array.isArray(raw.runways)||raw.runways.length>72)throw Error("Invalid runway configuration");
 const seen=new Set(),runways=raw.runways.map(r=>{if(!runwayEnd(r?.end)||seen.has(r.end)||typeof r.departure!=="boolean"||typeof r.arrival!=="boolean")throw Error("Invalid runway permission");seen.add(r.end);const policy={};
 for(const op of ["departure","arrival"]){for(const suffix of ["Excluded","Preferred"]){const key=op+suffix,ids=r[key];if(ids==null)continue;if(!Array.isArray(ids)||ids.length>100||new Set(ids).size!==ids.length||ids.some(id=>!getAircraft(id)))throw Error("Invalid runway aircraft restriction");if(ids.length)policy[key]=[...ids];}if(policy[op+"Excluded"]?.some(id=>policy[op+"Preferred"]?.includes(id)))throw Error("Aircraft cannot be both excluded and preferred");}
 return {end:r.end,departure:r.departure,arrival:r.arrival,...policy};});
 const name=raw.name==null?null:typeof raw.name==="string"?raw.name.trim():"";if(name!==null&&(!name||name.length>60))throw Error("Invalid configuration name");
 return {flow:raw.flow,...(name!==null?{name}:{}),runways};
}
export function validateOperatingConfigurations(raw){
 if(raw==null)return [];
 if(!Array.isArray(raw)||raw.length>36)throw Error("Invalid runway configurations");
 const list=raw.map(validateOperatingConfiguration);if(new Set(list.map(c=>c.flow)).size!==list.length)throw Error("Duplicate runway configuration");return list;
}
export function operatingConfigurations(profile,airportId){return profile?.airportPreferences?.find(p=>p.airportId===airportId)?.operatingConfigurations||[];}
export const MAX_COLLECTORS=8;
export function collectionWayIds(rule){return rule?.collectionWayIds??(rule?.collectionWayId?[rule.collectionWayId]:[]);}
export function validateOperatingRule(raw){
 const name=typeof raw?.name==="string"?raw.name.trim():"";
 const collectors=collectionWayIds(raw),wayIds=raw?.wayIds??[],standIds=raw?.standIds??[];
 if(!Array.isArray(collectors)||collectors.length>MAX_COLLECTORS||collectors.some(id=>!osmWay(id))||new Set(collectors).size!==collectors.length)throw Error("Invalid collection taxiways");
 const collectionWayId=collectors[0]||null;
 if(!name||name.length>60||!flowCode(raw.flow)||!["arrival","departure"].includes(raw.direction)||!runwayEnd(raw.runwayEnd))throw Error("Invalid airport operating profile");
 if(!Array.isArray(standIds)||standIds.length>2000||standIds.some(id=>!osmStand(id))||new Set(standIds).size!==standIds.length)throw Error("Invalid operating profile stands");
 if(!Array.isArray(wayIds)||wayIds.length>(collectors.length?11:12)||wayIds.some(id=>!osmWay(id)||collectors.includes(id))||new Set(wayIds).size!==wayIds.length)throw Error("Invalid collection or common taxiways");
 const modelIds=raw.modelIds??[];
 if(!Array.isArray(modelIds)||modelIds.length>100||modelIds.some(id=>typeof id!=="string"||!id||id.length>100)||new Set(modelIds).size!==modelIds.length)throw Error("Invalid operating profile aircraft types");
 const programmedSegment=validateProgrammedSegment(raw.programmedSegment),programmedSegments=validateProgrammedVariants(raw.programmedSegments);
 if(programmedSegment&&programmedSegments)throw Error("Choose one programmed taxi storage format");
 if((programmedSegment||programmedSegments)&&(collectors.length||wayIds.length))throw Error("Choose either a programmed segment or a taxiway network");
 return {name,flow:raw.flow,direction:raw.direction,runwayEnd:raw.runwayEnd,...(programmedSegment?{programmedSegment}:{}),...(programmedSegments?{programmedSegments}:{}),standIds:[...standIds],collectionWayId,...(collectors.length>1?{collectionWayIds:[...collectors]}:{}),wayIds:[...wayIds],modelIds:[...modelIds]};
}
export function validateOperatingRules(raw){
 if(raw==null)return [];
 if(!Array.isArray(raw)||raw.length>200)throw Error("Invalid operating profiles");
 const rules=raw.map(validateOperatingRule);
 if(new Set(rules.map(r=>r.name)).size!==rules.length)throw Error("Duplicate operating profile name");
 return rules;
}
export function airportOperatingRules(profile,airportId){
 return profile?.airportPreferences?.find(p=>p.airportId===airportId)?.operatingRules||[];
}
// Select a shared direction for BOTH arrivals and departures using the same wind.
// Use the actual runway bearing when available, otherwise the runway designator.
// Missing/calm/variable wind uses the lowest configured direction consistently.
export function activeOperatingFlow(rules,wind,referenceHeading,runways=[]){
 const flows=[...new Set(rules.map(r=>r.flow))];
 if(!flows.length)return null;
 const direction=Number.isFinite(wind?.direction)&&wind.speedKt>0?wind.direction:null;
 if(direction===null)return flows.sort()[0];
 const heading=f=>runways.find(r=>r.ident.slice(0,2)===f)?.heading??Number(f)*10;
 flows.sort((a,b)=>delta(heading(a),direction)-delta(heading(b),direction)||a.localeCompare(b));
 // Never use an opposite configured flow in a headwind ranking if none matches.
 return delta(heading(flows[0]),direction)<=90?flows[0]:null;
}
export function operatingRunwaySelection(profile,airportId,operation,ranked,wind,referenceHeading,allEnds=ranked,modelId=null,forcedFlow=null){
 const rules=airportOperatingRules(profile,airportId),configs=operatingConfigurations(profile,airportId),flow=forcedFlow&&configs.some(c=>c.flow===forcedFlow)?forcedFlow:activeOperatingFlow(configs.length?configs:rules,wind,referenceHeading,allEnds);
 if(configs.length&&!flow)return {flow:null,restricted:true,runways:[],block:"no wind-compatible configured flow",configuredFlows:configs.map(c=>c.flow)};
 const config=configs.find(c=>c.flow===flow);
 if(config){const enabled=config.runways.filter(r=>r[operation]),eligible=enabled.filter(r=>!modelId||!r[operation+"Excluded"]?.includes(modelId)),allowed=new Set(eligible.map(r=>r.end)),preferred=new Set(eligible.filter(r=>modelId&&r[operation+"Preferred"]?.includes(modelId)).map(r=>r.end));
 const runways=ranked.filter(r=>allowed.has(r.ident)).map(r=>({...r,operatingFlow:flow})).sort((a,b)=>Number(preferred.has(b.ident))-Number(preferred.has(a.ident)));
 return {flow,restricted:true,runways,...(!runways.length?{block:allowed.size?"permitted runway unavailable":enabled.length?"aircraft type prohibited":"no runway enabled",allowedEnds:[...allowed]}:{})};}
 const applicable=rules.filter(r=>r.flow===flow&&r.direction===operation);
 if(!applicable.length)return {flow,restricted:false,runways:ranked};
 const allowed=new Set(applicable.map(r=>r.runwayEnd));
 const runways=ranked.filter(r=>allowed.has(r.ident)).map(r=>({...r,operatingFlow:flow}));return {flow,restricted:true,runways,...(!runways.length?{block:"preferred profile runway unavailable",allowedEnds:[...allowed]}:{})};
}
export function operatingRulesForRunway(profile,airportId,operation,runway){
 if(!runway?.operatingFlow)return [];
 return airportOperatingRules(profile,airportId).filter(r=>r.flow===runway.operatingFlow&&r.direction===operation&&r.runwayEnd===runway.ident);
}
export function operatingStandIds(profile,airportId,operation,runway,modelId=null){
 return [...new Set(operatingRulesForRunway(profile,airportId,operation,runway).filter(r=>!r.modelIds?.length||modelId==null||r.modelIds.includes(modelId)).flatMap(r=>r.standIds))];
}
export function operatingStandRank(profile,airportId,operation,runway,standId,modelId=null){
 const rules=operatingRulesForRunway(profile,airportId,operation,runway).filter(r=>!r.modelIds?.length||r.modelIds.includes(modelId));
 return rules.some(r=>r.standIds.includes(standId))?2:rules.some(r=>!r.standIds.length)?1:0;
}
export function operatingTaxiOptions(profile,airportId,operation,runway,standId,modelId=null){
 const rules=operatingRulesForRunway(profile,airportId,operation,runway).filter(r=>(!r.modelIds?.length||r.modelIds.includes(modelId))&&(!r.standIds.length||r.standIds.includes(standId)));
 const result=[];
 for(const r of rules){
  // Within airport operating profiles, explicit aircraft types take priority over generic rules.
  // Flight-specific overrides still rank higher; stand-specific matching rules rank within each group.
  const rank=(r.standIds.length?75:65)+(r.modelIds?.length?20:0);
  const variants=programmedVariants(r);
  if(variants.length){
   for(const segment of variants)result.push({mode:"full",wayIds:[],programmedSegment:segment,speedKt:22.5,rank,preferredWayIds:[],preferenceName:r.name});
   continue;
  }
  const collectors=collectionWayIds(r);
  for(const id of collectors.length?collectors:[null]){
   const ways=id?(operation==="departure"?[id,...r.wayIds]:[...r.wayIds,id]):r.wayIds;
   result.push({mode:"full",wayIds:ways,speedKt:22.5,rank,preferredWayIds:[...collectors,...r.wayIds],operatingNetwork:[...collectors,...r.wayIds],preferenceName:r.name});
   if(id&&r.wayIds.length)result.push({mode:"full",wayIds:[id],speedKt:22.5,rank:rank-1,preferredWayIds:[...collectors,...r.wayIds],preferenceName:r.name});
  }
 }
 return result.sort((a,b)=>b.rank-a.rank);
}
export function mergeOperatingTaxiOptions(ordinary,operating){
 return [...ordinary,...operating].sort((a,b)=>b.rank-a.rank);
}

export function copyOperatingPermissions(source,targetFlow,runways){
 const pairs=new Map();for(const r of runways||[]){if(r.closed||!runwayEnd(r.le)||!runwayEnd(r.he))continue;pairs.set(r.le,r.he);pairs.set(r.he,r.le);}
 const ends=configurationRunwayEnds(runways),result=new Map(ends.map(end=>[end,{end,departure:false,arrival:false}]));
 for(const r of source.runways){const opposite=pairs.get(r.end),end=r.end.slice(0,2)===source.flow&&opposite?.slice(0,2)===targetFlow?opposite:r.end.slice(0,2)===targetFlow&&opposite?.slice(0,2)===source.flow?opposite:r.end;
 if(result.has(end))result.set(end,{...r,end});}
 return validateOperatingConfiguration({flow:targetFlow,runways:[...result.values()]}).runways;
}
