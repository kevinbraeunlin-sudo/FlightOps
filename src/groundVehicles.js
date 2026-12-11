// Asset identities only: game classes are not certified towing limits.
export const GROUND_VEHICLES=Object.freeze([
 {id:"schopf_f59",name:"SCHOPF F59",classId:"light",classLabel:"Light"},
 {id:"tld_tpx_100_e",name:"TLD TPX-100-E",classId:"medium",classLabel:"Medium"},
 {id:"gs_td400",name:"GS TD400",classId:"heavy",classLabel:"Heavy"},
 {id:"jbt_b1200",name:"JBT B1200",classId:"super_heavy",classLabel:"Super Heavy"}
].map(v=>Object.freeze({...v,kind:"pushback_tug",iconPath:"ground-vehicle-icons/"+v.id+".png"})));
export const GROUND_VEHICLE_ICON_PATHS=new Set(GROUND_VEHICLES.map(v=>v.iconPath));
export function getGroundVehicle(id){return GROUND_VEHICLES.find(v=>v.id===id)??null;}
