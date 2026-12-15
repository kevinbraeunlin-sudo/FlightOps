import {getAircraft} from "./aircraft.js";
import {defaultCabin,validateCabin,validateStoredCabin,CABIN_CLASSES} from "./cabin.js";
import {updateCabinRows,seatsPerRow} from "./cabinLayout.js";

export function supportsAirlineCabin(model){
 return !!model?.marketEligible&&model.role!=="cargo"&&Number.isSafeInteger(model.maxPassengers)&&model.maxPassengers>0;
}
// One explicit passenger cabin per model. Older saves without a standard
// use the oldest installed cabin as a read-only default until explicitly saved.
export function validateAirlineCabins(value){
 if(value==null)return [];
 if(!Array.isArray(value)||value.length>500)throw Error("Invalid airline cabin standards");
 const seen=new Set();
 return value.map(entry=>{
  const model=getAircraft(entry?.modelId);
  if(!supportsAirlineCabin(model)||seen.has(model.id))throw Error("Invalid or duplicate airline cabin model");
  seen.add(model.id);
  return {modelId:model.id,cabin:validateStoredCabin(model,entry.cabin)};
 }).sort((a,b)=>a.modelId.localeCompare(b.modelId));
}
export function airlineCabin(profile,model){
 const entry=(profile.airlineCabins||[]).find(x=>x.modelId===model.id);
 if(entry)return validateStoredCabin(model,entry.cabin);
 const oldest=(profile.fleet||[]).filter(a=>a.modelId===model.id&&a.cabin).sort((a,b)=>(a.acquiredAt??0)-(b.acquiredAt??0)||a.id-b.id)[0];
 return oldest?validateStoredCabin(model,oldest.cabin):defaultCabin(model);
}
export function hasAirlineCabin(profile,modelId){
 return (profile.airlineCabins||[]).some(x=>x.modelId===modelId);
}
export function sameCabin(a,b){
 return !!a&&!!b&&CABIN_CLASSES.every(({id})=>a[id]?.count===b[id]?.count&&a[id]?.style===b[id]?.style);
}
export function saveAirlineCabin(profile,action){
 const model=getAircraft(action.modelId);
 if(!supportsAirlineCabin(model))throw Error("Choose a supported passenger aircraft type");
 const entries=validateAirlineCabins(profile.airlineCabins).filter(x=>x.modelId!==model.id);
 const cabin=validateCabin(model,action.cabin);
 return {...profile,airlineCabins:validateAirlineCabins([...entries,{modelId:model.id,cabin}])};
}

// Suggested game cabin, not a manufacturer's certified seat map.
// Preserve the factory all-economy cabin for explicit factory orders and
// legacy data. An established airline standard always wins over this suggestion.
export function suggestedStandardCabin(model){
 let cabin=defaultCabin(model);
 if(!supportsAirlineCabin(model))return cabin;
 const regional=model.role==="regional",wide=model.role==="wide";
 const row=(id,ratio,style)=>Math.max(1,Math.round(model.maxPassengers*ratio/seatsPerRow(model,id,style)));
 if(!regional)cabin=updateCabinRows(model,cabin,"business",row("business",wide?.08:.05,wide?"lieflat":"recliner"),wide?"lieflat":"recliner");
 cabin=updateCabinRows(model,cabin,"premium",row("premium",wide?.10:.08,"standard"),"standard");
 return validateCabin(model,cabin);
}
export function planningStandardCabin(profile,model){
 return hasAirlineCabin(profile,model.id)||(profile.fleet||[]).some(a=>a.modelId===model.id&&a.cabin)?airlineCabin(profile,model):suggestedStandardCabin(model);
}
