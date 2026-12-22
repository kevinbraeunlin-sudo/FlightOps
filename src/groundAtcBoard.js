// Ground-only ATC strip board, derived from the current authoritative POE
// checkpoint. No extra dispatcher, motion grants or historical flight scan.
import {flightStrip,stripController} from './progressiveFlightStrip.js';
import {towerOwners} from './progressiveTower.js';
import {landingOwners} from './progressiveLanding.js';
export const GROUND_ATC_ROLES=['Delivery','Ground','Tower'];
export function groundAtcBoard(state,scenario){
 const at=state?.cursor??null,rows=[],airports=new Map((scenario?.mappedAirports??[scenario?.profile?.homebase].filter(Boolean)).map(a=>[a.id,a])),fleet=new Map((scenario?.profile?.fleet??[]).map(a=>[a.id,a]));
 if(!state||!Number.isSafeInteger(at))return {at,rows,airports:[],owners:[]};
 const runwayOwners=[...towerOwners(state),...landingOwners(state)].map(o=>({aircraftId:o.id,airportId:o.airportId,runway:o.ident??o.key,key:o.key,stage:o.stage}));
 for(const t of state.tails??[]){
  const r=state.records?.[t.flightKey],g=r?.groundPreview,a=r?.actual;
  if(!r||r.aircraftId!==t.id||a?.IN!=null||r.status==='complete'||t.airportId==null||a?.OFF!=null&&a.ON==null||g?.pose?.airborne===true)continue;
  const controller=stripController(r,t);if(!GROUND_ATC_ROLES.includes(controller))continue;
  const strip=flightStrip(r,t,at),aircraft=fleet.get(t.id),airportId=t.airportId,stand=(state.parkedStands??state.initialStands??{})[t.id],prefix=scenario?.carriers?.[t.id]??scenario?.profile?.airlineIcao??'';
  const crossing=g?.crossing,contact=g?.crossingContact;
  rows.push({...strip,flightKey:t.flightKey,airportId,airportCode:airports.get(airportId)?.icao??airports.get(airportId)?.ident??String(airportId),callsign:prefix+String(r.number??''),registration:aircraft?.registration??null,modelId:t.modelId,standLabel:g?.taxiIn?.stand?.label??r.arrivalStand?.stand?.label??g?.stand?.label??stand?.label??r.departureStand?.label??null,scheduled:r.scheduled,readyAt:r.readyAt??null,speedKt:g?.pose?.groundSpeedKt??null,activeCrossing:crossing?.plan?.key??null,nextCrossing:contact?.next?.key??null,wait:strip.wait??r.reason??null,clearances:strip.clearances.filter(c=>GROUND_ATC_ROLES.includes(c.controller))});
 }
 rows.sort((a,b)=>a.airportCode.localeCompare(b.airportCode)||(a.scheduled??0)-(b.scheduled??0)||a.flightKey.localeCompare(b.flightKey));
 const ids=new Set([...rows.map(r=>r.airportId),...runwayOwners.map(o=>o.airportId)].filter(id=>id!=null));
 return {at,rows,airports:[...ids].map(id=>({id,code:airports.get(id)?.icao??airports.get(id)?.ident??String(id)})).sort((a,b)=>a.code.localeCompare(b.code)),owners:runwayOwners};
}
