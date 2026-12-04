import {getAircraft} from "./aircraft.js";
import {suitable,assignParkedStand} from "./gatePlanning.js";
import {startDispatch} from "./dispatcher.js";
export function deliveryStandState(stand,model,gateState,airportId,allowUnknown=false){
 if(!stand.position||!stand.accessPath?.length||stand.parkingVersion!==2)return "unverified";
 if(gateState?.occupied?.some(o=>o.airportId===airportId&&o.stand.id===stand.id))return "occupied";
 if(gateState?.reservations?.some(o=>o.airportId===airportId&&o.stand.id===stand.id))return "reserved";
 return suitable(stand,model,allowUnknown)?"free":"incompatible";
}
// Called after the order is priced, within the same save transaction. Failure commits neither money nor aircraft.
export function parkDeliveredOrder(previous,next,at,standIds,stands){
 const newAircraft=next.fleet.slice(previous.fleet.length),airportId=next.homebase.id;
 if(!Array.isArray(standIds)||standIds.length!==newAircraft.length||new Set(standIds).size!==standIds.length)throw Error("Select a different delivery stand for every aircraft");
 let dispatch=previous.dispatch||{...startDispatch(previous,at),cursor:at};
 if(dispatch.cursor!==at)throw Error("Synchronize operations before delivery");
 dispatch={...dispatch,tails:[...dispatch.tails,...newAircraft.map(a=>({id:a.id,location:a.location,readyAt:at,last:null}))]};
 for(let i=0;i<newAircraft.length;i++){
  const a=newAircraft[i],s=stands?.find(x=>x.id===standIds[i]);
  if(!s||deliveryStandState(s,getAircraft(a.modelId),dispatch.gateState,airportId,next.unlimitedTestFunds===true||a.testFunded===true)!=="free")throw Error("Delivery stand is occupied, reserved, incompatible or unavailable");
  dispatch=assignParkedStand(next,dispatch,at,airportId,a.id,s.id,stands);
 }
 return {...next,dispatch};
}
