import eddf from "./reference-data/EDDF.json" with {type:"json"};
// Four individually matched simulator stand-capacity facts, not an imported
// airport database or an assertion of current real-world clearance. Exact
// mapped feature ID, label and geometry guard remain mandatory.
const munich=[
 {
  "featureId": "way/511525997",
  "ref": "214",
  "lat": 48.3541124,
  "lon": 11.7926518,
  "code": "F"
 },
 {
  "featureId": "way/509623366",
  "ref": "250",
  "lat": 48.3547355,
  "lon": 11.7977602,
  "code": "F"
 },
 {
  "featureId": "way/509473634",
  "ref": "317",
  "lat": 48.3531879,
  "lon": 11.7998039,
  "code": "F"
 },
 {
  "featureId": "way/509618265",
  "ref": "318",
  "lat": 48.3524213,
  "lon": 11.7999643,
  "code": "F"
 }
];
const data=new Map([[eddf.airport,{source:eddf.source,sourceType:"scenery-reference",stands:new Map(eddf.stands.map(s=>[s.featureId,s]))}],["EDDM",{source:"IFATC EDDM simulation gate reference: https://ifatc.org/gates?code=EDDM (checked 2026-12-15)",sourceType:"ifatc-simulation",stands:new Map(munich.map(s=>[s.featureId,s]))}]]);
const normalize=s=>String(s||"").toUpperCase().replace(/\s+/g,"");
export function sceneryStandCapacity(airport,feature){
 const pack=data.get(String(airport||"").toUpperCase()),s=pack?.stands.get(feature?.id);
 if(!s||normalize(feature.ref||feature.name)!==normalize(s.ref))return null;
 const close=(feature.geometry||[]).some(p=>Math.hypot((s.lat-p.lat)*110574,(s.lon-p.lon)*111320*Math.cos(s.lat*Math.PI/180))<=40);
 return close?{code:s.code,source:pack.source,sourceType:pack.sourceType}:null;
}
