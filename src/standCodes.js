// Offline, airport-scoped stand capacity for simulation only.
export const CODE_LIMITS=Object.freeze({A:15,B:24,C:36,D:52,E:65,F:80});
export function aircraftCode(span){return Number.isFinite(span)&&span>0?Object.keys(CODE_LIMITS).find(c=>span<CODE_LIMITS[c])||null:null;}
// A–F is an upper capacity bound, not an exact aircraft-to-stand match.
export function standCodeAccepts(standCode,modelCode){
 return Object.hasOwn(CODE_LIMITS,standCode)&&Object.hasOwn(CODE_LIMITS,modelCode)&&CODE_LIMITS[modelCode]<=CODE_LIMITS[standCode];
}
export function normalizeStandRef(ref){const s=String(ref||"").toUpperCase().replace(/\s+/g,"");const m=s.match(/^([A-Z]*)(\d+)([A-Z]*)$/);return m?m[1]+Number(m[2])+m[3]:null;}
export function standCapacity(airport,ref,span,entry=null){
 const ident=String(airport||"").toUpperCase(),key=normalizeStandRef(ref);
 // Exact owner-reported simulation stand refs; no scraped third-party database.
 const reported=(ident==="EDDS"&&key==="9A"||ident==="EDDF"&&["A62","A69"].includes(key))?"E":null;
 const code=entry?.code||reported;
 const exact=[span,entry?.maxWingspanM].filter(v=>Number.isFinite(v)&&v>0);
 return {maxWingspanM:exact.length?Math.min(...exact):null,...(code?{standCode:code,capacitySource:entry?.code?(["scenery-reference","ifatc-simulation"].includes(entry.sourceType)?entry.sourceType:"published-pack"):"owner-reported"}:{}),...(entry?.source?{capacityReference:entry.source}:{}),...(code||exact.length?{capacityCatalog:true}:{})};
}
// Optional supplemental facts in a prepared package. Match actual physical feature IDs,
// never guess based on a terminal label. License is documented by the package maintainer.
export function normalizePackStandCapacities(raw,features){
 if(raw==null)return [];
 if(!Array.isArray(raw)||raw.length>18000)throw Error("Invalid stand capacity supplement");
 const ids=new Set(features.filter(f=>f.kind==="parking_position").map(f=>f.id)),seen=new Set();
 return raw.map(e=>{
 if(!e||!ids.has(e.featureId)||seen.has(e.featureId)||e.code!=null&&!Object.hasOwn(CODE_LIMITS,e.code)||e.maxWingspanM!=null&&(!Number.isFinite(e.maxWingspanM)||e.maxWingspanM<=0||e.maxWingspanM>200)||e.code==null&&e.maxWingspanM==null||typeof e.source!=="string"||!e.source.trim()||e.source.length>500||typeof e.license!=="string"||!e.license.trim()||e.license.length>160)throw Error("Invalid stand capacity entry");
 seen.add(e.featureId);return {featureId:e.featureId,...(e.code?{code:e.code}:{}),...(e.maxWingspanM!=null?{maxWingspanM:e.maxWingspanM}:{}),source:e.source,license:e.license};
 });
}
export function applyStandCodeOverrides(stands,profile,airportId){
 const rules=profile?.airportPreferences?.find(p=>p.airportId===airportId)?.standCodes||[];
 if(!rules.length)return stands;
 const byId=new Map(rules.map(r=>[r.featureId,r.code]));
 return stands.map(s=>byId.has(s.id)?{...s,standCode:byId.get(s.id),capacitySource:"manual",capacityReference:"Local simulation setting",capacityCatalog:true}:s);
}
export function standCapacityCoverage(stands){return {total:stands.length,known:stands.filter(s=>s.standCode||s.maxWingspanM!=null).length,unknown:stands.filter(s=>!s.standCode&&s.maxWingspanM==null).length};}
export function capacityLabel(s){return [s.standCode?"Code "+s.standCode:null,s.maxWingspanM!=null?s.maxWingspanM+" m":null,s.capacitySource==="manual"?"Manual setting":s.capacitySource==="owner-reported"?"Owner-reported":s.capacitySource==="scenery-reference"?"Scenery reference":s.capacitySource?"Source supplied":null].filter(Boolean).join(" · ")||"Capacity unverified";}

// Bulk editor uses the existing per-model rule format; a class is a UI selection,
// not a new independent rule with ambiguous precedence.
export function aircraftCodeMembers(models,code){
 return models.filter(m=>aircraftCode(m.wingspanM)===code);
}
export function commonGateSelection(models,rules){
 const byId=new Map(rules.map(r=>[r.modelId,r.standIds]));
 const sets=models.map(m=>byId.get(m.id)??null);
 const key=ids=>ids===null?"automatic":JSON.stringify([...ids].sort());
 const mixed=sets.some(ids=>key(ids)!==key(sets[0]??null));
 return {mixed,ids:mixed?null:sets[0]===undefined||sets[0]===null?null:[...sets[0]]};
}
