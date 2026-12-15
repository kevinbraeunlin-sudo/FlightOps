import {CODE_LIMITS} from "./standCodes.js";
// Airport-scoped, versioned corrections. Exact source fingerprint, never nearest stand.
export const XP_CORRECTIONS=Object.freeze([{id:"MMMX-gate26-capacity-v1",airport:"MMMX",kind:"stand-code",name:"T1 Gate 26",coordinates:[-99.07904244,19.43641589],heading:291.5,expected:"C",value:"F",status:"accepted",provenance:"Owner-reported FlightOps simulation capacity"}]);
export function applyXpCorrections(pack,records=XP_CORRECTIONS){
 const capacities=new Map(pack.standCapacities.map(c=>[c.featureId,c])),report=[],seen=new Set();
 for(const r of records.filter(r=>r.airport===pack.code)){
  const matches=pack.features.filter(f=>f.kind==="parking_position"&&f.ref===r.name);
  const f=matches[0],p=f?.geometry?.[0];
  const valid=r.kind==="stand-code"&&Object.hasOwn(CODE_LIMITS,r.value)&&matches.length===1&&p&&p.lon===r.coordinates?.[0]&&p.lat===r.coordinates?.[1]&&f.xpHeading===r.heading&&f.xpMaxCode===r.expected;
  if(r.status!=="accepted"||!valid||seen.has(f?.id)){report.push({id:r.id,status:r.status!=="accepted"?"pending":"conflict"});continue;}
  seen.add(f.id);capacities.set(f.id,{featureId:f.id,code:r.value,source:r.provenance});report.push({id:r.id,status:"applied",featureId:f.id});
 }
 return {...pack,standCapacities:[...capacities.values()],xpCorrectionReport:report};
}
