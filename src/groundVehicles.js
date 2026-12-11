// Display reference dimensions only: no certified towing limits or collision envelopes.
export const GROUND_VEHICLES=Object.freeze([
 {id:"schopf_f59",name:"SCHOPF F59",classId:"light",classLabel:"Light",lengthM:3.95,widthM:1.8,dimensionSource:"https://aviaco-gse.com/ground-support-equipment/aircraft-pushback-tractors/schopf-f59"},
 {id:"tld_tpx_100_e",name:"TLD TPX-100-E",classId:"medium",classLabel:"Medium",lengthM:6.5,widthM:2.5,dimensionSource:"https://www.airportsystems.de/ground-support-equipment/aircraft-pushback-tractors/tld-tpx-100-e.html"},
 {id:"gs_td400",name:"GS TD400",classId:"heavy",classLabel:"Heavy",lengthM:7,widthM:2.8,dimensionEstimated:true,dimensionSource:"https://www.gs-equip.com/ground-support-equipment/aircraft-tow-tug/td400-heavy-duty-aircraft-pushback.html"},
 {id:"jbt_b1200",name:"JBT B1200",classId:"super_heavy",classLabel:"Super Heavy",lengthM:7.65,widthM:2.9,dimensionSource:"https://manuals.plus/m/3bd7f53f94cb227509d1df277f23b47b8486e3ad74135b065de025b5d0d2d8f3"}
].map(v=>Object.freeze({...v,kind:"pushback_tug",iconPath:"ground-vehicle-icons/"+v.id+".png"})));
export const GROUND_VEHICLE_ICON_PATHS=new Set(GROUND_VEHICLES.map(v=>v.iconPath));
export function getGroundVehicle(id){return GROUND_VEHICLES.find(v=>v.id===id)??null;}

// Provisional game classes only. Not a real-world certified tow compatibility table.
export function gameTugForAircraft(model){
 if(!model||!Number.isFinite(model.lengthM)||model.lengthM<=0||!Number.isFinite(model.wingspanM)||model.wingspanM<=0)return null;
 if(model.id==="a380-800"||String(model.id||"").startsWith("747-")||model.id==="747sp"||model.wingspanM>=65)return getGroundVehicle("jbt_b1200");
 if(model.wingspanM>36||model.role==="wide"||model.role==="cargo")return getGroundVehicle("gs_td400");
 return getGroundVehicle(model.role==="regional"&&model.wingspanM<=30?"schopf_f59":"tld_tpx_100_e");
}
