// FlightOps simulator airport flow rules; not real-world airport authorization.
const osmWay=id=>typeof id==="string"&&/^way\/[1-9][0-9]{0,15}$/.test(id);
const osmStand=id=>typeof id==="string"&&/^(node|way)\/[1-9][0-9]{0,15}$/.test(id);
const runwayEnd=id=>typeof id==="string"&&/^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(id);
const flowCode=id=>typeof id==="string"&&/^(0[1-9]|[12][0-9]|3[0-6])$/.test(id);
const delta=(a,b)=>Math.abs(((a-b+540)%360)-180);
export function validateOperatingRule(raw){
 const name=typeof raw?.name==="string"?raw.name.trim():"";
 const collectionWayId=raw?.collectionWayId||null,wayIds=raw?.wayIds??[],standIds=raw?.standIds??[];
 if(!name||name.length>60||!flowCode(raw.flow)||!["arrival","departure"].includes(raw.direction)||!runwayEnd(raw.runwayEnd))throw Error("Invalid airport operating profile");
 if(!Array.isArray(standIds)||standIds.length>2000||standIds.some(id=>!osmStand(id))||new Set(standIds).size!==standIds.length)throw Error("Invalid operating profile stands");
 if(collectionWayId!==null&&!osmWay(collectionWayId)||!Array.isArray(wayIds)||wayIds.length>(collectionWayId?11:12)||wayIds.some(id=>!osmWay(id)||id===collectionWayId)||new Set(wayIds).size!==wayIds.length)throw Error("Invalid collection or common taxiways");
 return {name,flow:raw.flow,direction:raw.direction,runwayEnd:raw.runwayEnd,standIds:[...standIds],collectionWayId,wayIds:[...wayIds]};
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
// Missing/calm/variable wind uses the established default ranked direction.
export function activeOperatingFlow(rules,wind,referenceHeading,runways=[]){
 const flows=[...new Set(rules.map(r=>r.flow))];
 if(!flows.length)return null;
 const direction=Number.isFinite(wind?.direction)&&wind.speedKt>0?wind.direction:referenceHeading;
 if(!Number.isFinite(direction))return flows[0];
 const heading=f=>runways.find(r=>r.ident.slice(0,2)===f)?.heading??Number(f)*10;
 flows.sort((a,b)=>delta(heading(a),direction)-delta(heading(b),direction)||a.localeCompare(b));
 // No matching configured direction: fall back to ordinary wind-based selection.
 return delta(heading(flows[0]),direction)<=90?flows[0]:null;
}
export function operatingRunwaySelection(profile,airportId,operation,ranked,wind,referenceHeading,allEnds=ranked){
 const rules=airportOperatingRules(profile,airportId),flow=activeOperatingFlow(rules,wind,referenceHeading,allEnds);
 const applicable=rules.filter(r=>r.flow===flow&&r.direction===operation);
 if(!applicable.length)return {flow,restricted:false,runways:ranked};
 const allowed=new Set(applicable.map(r=>r.runwayEnd));
 return {flow,restricted:true,runways:ranked.filter(r=>allowed.has(r.ident)).map(r=>({...r,operatingFlow:flow}))};
}
export function operatingRulesForRunway(profile,airportId,operation,runway){
 if(!runway?.operatingFlow)return [];
 return airportOperatingRules(profile,airportId).filter(r=>r.flow===runway.operatingFlow&&r.direction===operation&&r.runwayEnd===runway.ident);
}
export function operatingStandIds(profile,airportId,operation,runway){
 return [...new Set(operatingRulesForRunway(profile,airportId,operation,runway).flatMap(r=>r.standIds))];
}
export function operatingStandRank(profile,airportId,operation,runway,standId){
 const rules=operatingRulesForRunway(profile,airportId,operation,runway);
 return rules.some(r=>r.standIds.includes(standId))?2:rules.some(r=>!r.standIds.length)?1:0;
}
export function operatingTaxiOptions(profile,airportId,operation,runway,standId){
 const rules=operatingRulesForRunway(profile,airportId,operation,runway).filter(r=>!r.standIds.length||r.standIds.includes(standId));
 const result=[];
 for(const r of rules){
  const rank=r.standIds.length?75:65;
  const ways=r.collectionWayId?(operation==="departure"?[r.collectionWayId,...r.wayIds]:[...r.wayIds,r.collectionWayId]):r.wayIds;
  result.push({mode:"full",wayIds:ways,speedKt:22.5,rank});
  if(r.collectionWayId&&r.wayIds.length)result.push({mode:"full",wayIds:[r.collectionWayId],speedKt:22.5,rank:rank-1});
 }
 return result.sort((a,b)=>b.rank-a.rank);
}
export function mergeOperatingTaxiOptions(ordinary,operating){
 return [...ordinary,...operating].sort((a,b)=>b.rank-a.rank);
}
