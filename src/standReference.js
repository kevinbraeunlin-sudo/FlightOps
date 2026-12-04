import eddf from "./reference-data/EDDF.json" with {type:"json"};
const data=new Map([[eddf.airport,{source:eddf.source,stands:new Map(eddf.stands.map(s=>[s.featureId,s]))}]]);
const normalize=s=>String(s||"").toUpperCase().replace(/\s+/g,"");
export function sceneryStandCapacity(airport,feature){
 const pack=data.get(String(airport||"").toUpperCase()),s=pack?.stands.get(feature?.id);
 if(!s||normalize(feature.ref||feature.name)!==normalize(s.ref))return null;
 const close=(feature.geometry||[]).some(p=>Math.hypot((s.lat-p.lat)*110574,(s.lon-p.lon)*111320*Math.cos(s.lat*Math.PI/180))<=40);
 return close?{code:s.code,source:pack.source,sourceType:"scenery-reference"}:null;
}
