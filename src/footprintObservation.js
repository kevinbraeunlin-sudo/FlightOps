// Read-only checkpoint observations of current ground aircraft protection boxes.
// Includes parked aircraft; unlike the prospective planner, does not alter dispatch.
import {aircraftFootprint,projectAirportMetres,footprintRadius,protectedFootprintsOverlap} from "./aircraftFootprints.js";
import {getAircraft} from "./aircraft.js";
export function observeFootprints(markers,airport){
 const rows=[],pairs=[];let unknown=0;
 for(const m of markers||[]){
  if(!m.parked&&m.airborne!==false)continue;
  if(!Number.isFinite(m.lat)||!Number.isFinite(m.lng)||Math.abs(m.lat-airport.lat)>.16||Math.abs(m.lng-airport.lng)>.25)continue;
  const model=getAircraft(m.modelId)||null;
  if(!model||!Number.isFinite(model.lengthM)||!Number.isFinite(model.wingspanM)||!Number.isFinite(m.heading)){unknown++;continue;}
  const shape=aircraftFootprint({...projectAirportMetres(m,airport),heading:m.heading,lengthM:model.lengthM,wingspanM:model.wingspanM});
  rows.push({id:m.id,number:m.number,parked:!!m.parked,shape,radius:footprintRadius(shape)});
 }
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  const a=rows[i],b=rows[j];
  if(protectedFootprintsOverlap(a.shape,b.shape,a.radius,b.radius))pairs.push({ids:[a.id,b.id],numbers:[a.number,b.number],parkedPair:a.parked&&b.parked});
 }
 return {checked:rows.length,unknown,pairs,movingPairs:pairs.filter(p=>!p.parkedPair).length,parkedPairs:pairs.filter(p=>p.parkedPair).length};
}
