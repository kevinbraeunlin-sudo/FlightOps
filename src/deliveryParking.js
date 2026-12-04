import {getAircraft} from "./aircraft.js";
import {suitable,assignParkedStand} from "./gatePlanning.js";
import {startDispatch} from "./dispatcher.js";
import {rankedRunways,bearing} from "./runwayPlanning.js";
import {planGroundDeparture} from "./groundMovement.js";
import {isPreferredStand,airportPreference,standDeparturePreference} from "./airportPreferences.js";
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

 // Automatic delivery is a recommendation before purchase, not a relocation of a parked tail.
export function deliveryCandidates(profile,model,stands,selected=[]){
 const airportId=profile.homebase.id,pref=airportPreference(profile,airportId),used=new Set(selected.filter(Boolean));
 return (stands||[]).filter(s=>!used.has(s.id)&&deliveryStandState(s,model,profile.dispatch?.gateState,airportId,profile.unlimitedTestFunds===true)==="free").sort((a,b)=>Number(!!b.standCode||b.maxWingspanM!=null)-Number(!!a.standCode||a.maxWingspanM!=null)||Number(isPreferredStand(profile,airportId,b.id,pref))-Number(isPreferredStand(profile,airportId,a.id,pref))||Number(b.terminalNear===true)-Number(a.terminalNear===true)||Number(a.remote)-Number(b.remote)||a.label.localeCompare(b.label,undefined,{numeric:true}));
}
export function deliveryDepartureReady(data,profile,modelId,stand,runways){
 const airport=profile.homebase;
 const oriented=standDeparturePreference(profile,airport.id,stand.id).mode==="rollout"?{...stand,heading:bearing(stand.accessPath[0],stand.accessPath[1])}:stand;
 const candidates=rankedRunways(runways,null,0,{airport,operation:"departure"});
 return candidates.some(runway=>!!planGroundDeparture(data,profile,airport.id,modelId,oriented,runway));
}
