// One verified, distinct gate per supported aircraft type in this native
// rollout. Derive capacity from admitted combinations, never a global cap.
import {airportAdmission} from "./airportAdmission.js";
export function nativeFleetStandAssignments(profile,admission=airportAdmission){
 const home=profile?.homebase,entry=admission.entryFor(home),fleet=profile?.fleet;
 if(!entry||!Array.isArray(fleet)||!fleet.length)throw Error("Native fleet requires a verified homebase and aircraft");
 const assigned=new Map(),used=new Set();
 for(const a of fleet){
  const ids=[...new Set(entry.combinations.filter(c=>c.modelId===a.modelId&&c.direction==="departure"&&entry.combinations.some(x=>x.modelId===a.modelId&&x.standId===c.standId&&x.direction==="arrival")).map(c=>c.standId))];
  if(ids.length!==1||used.has(ids[0])||assigned.has(a.id))throw Error("No distinct admitted native gate for "+a.modelId);
  assigned.set(a.id,ids[0]);used.add(ids[0]);
 }
 return assigned;
}
