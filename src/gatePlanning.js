import {bearing} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
import {airportPreference,isPreferredStand} from "./airportPreferences.js";
const MIN=60000,LEAD=20*MIN,BUFFER=2*MIN;
const key=f=>f.routeId+":"+f.scheduled;
const validId=n=>Number.isSafeInteger(n)&&n>0;
const validTime=n=>Number.isSafeInteger(n)&&n>=Date.UTC(2000,0,1)-1&&n<=Date.UTC(2100,0,3);
const validPoint=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
function standPosition(data,f){
 const graph=data.graph,ids=graph?.positions?.find(p=>p.featureId===f.id)?.connectedNodeIds||[];
 const taxi=(graph?.edges||[]).filter(e=>["taxiway","taxilane"].includes(e.kind));
 for(const nodeId of ids){
  const n=graph.nodes?.[nodeId],edge=taxi.find(e=>e.from===nodeId||e.to===nodeId),other=edge&&graph.nodes[edge.from===nodeId?edge.to:edge.from];
  if(!n||!other)continue;
  const position={lat:n.lat,lng:n.lon},towards={lat:other.lat,lng:other.lon};
  if(validPoint(position)&&validPoint(towards))return {position,heading:(bearing(position,towards)+180)%360,nodeId};
 }
 // An isolated physical stand may be displayed, but must never become an inferred taxi link.
 const p=f.geometry[0],position={lat:p.lat,lng:p.lon};
 if(validPoint(position))return {position,heading:0};
 return {};
}
export function standCatalog(data){
 const refs=new Set(),out=[];
 for(const f of data?.features||[]){if(f.kind!=="parking_position"||!f.geometry?.length)continue;
 const label=(f.ref||f.name||f.id).slice(0,160);
 // Duplicate labelled OSM features must not become two available stands.
 if(refs.has(label))continue;refs.add(label);
 out.push({id:f.id,label,remote:f.remote===true,maxWingspanM:Number.isFinite(f.maxWingspanM)&&f.maxWingspanM>0?f.maxWingspanM:null,...standPosition(data,f)});
 }return out;
}
export function validateStand(s){
 if(s==null)return null;
 if(typeof s.id!=="string"||! /^(?:node|way)\/[1-9][0-9]{0,15}$/.test(s.id)||typeof s.label!=="string"||!s.label||s.label.length>160||typeof s.remote!=="boolean"||!(s.maxWingspanM===null||Number.isFinite(s.maxWingspanM)&&s.maxWingspanM>0&&s.maxWingspanM<=200))throw Error("Invalid stand");
 if(s.position!=null&&(!validPoint(s.position)||!Number.isFinite(s.heading)||s.heading<0||s.heading>=360||s.nodeId!=null&&!validId(s.nodeId)))throw Error("Invalid stand position");
 return {id:s.id,label:s.label,remote:s.remote,maxWingspanM:s.maxWingspanM,...(s.position?{position:{lat:s.position.lat,lng:s.position.lng},heading:s.heading,...(s.nodeId!=null?{nodeId:s.nodeId}:{})}:{})};
}
export function validateFlightGates(g){
 if(!g||!["pending","reserved","occupied","released","unavailable"].includes(g.status))throw Error("Invalid gate status");
 const departure=validateStand(g.departure),arrival=validateStand(g.arrival);
 if(["reserved","occupied","released"].includes(g.status)&&!arrival)throw Error("Missing assigned stand");
 return {departure,arrival,status:g.status};
}
export function validateGateState(g,fleet){
 if(!g||!Array.isArray(g.occupied)||!Array.isArray(g.reservations)||g.occupied.length>500||g.reservations.length>500)throw Error("Invalid gate state");
 const ids=new Set(fleet.map(a=>a.id)),occupiedIds=new Set(),occupiedStands=new Set(),reservedStands=new Set(),reservedFlights=new Set();
 const item=x=>{if(!ids.has(x.aircraftId)||!validId(x.airportId))throw Error("Invalid gate aircraft");const stand=validateStand(x.stand);if(!stand)throw Error("Missing stand");return {aircraftId:x.aircraftId,airportId:x.airportId,stand};};
 const occupied=g.occupied.map(x=>{const y=item(x),k=y.airportId+":"+y.stand.id;if(occupiedIds.has(y.aircraftId)||occupiedStands.has(k))throw Error("Duplicate stand occupancy");occupiedIds.add(y.aircraftId);occupiedStands.add(k);return y;});
 const reservations=g.reservations.map(x=>{const y=item(x),k=y.airportId+":"+y.stand.id;if(!validId(x.routeId)||!validTime(x.scheduled)||!validTime(x.eta)||reservedStands.has(k)||reservedFlights.has(key(x)))throw Error("Duplicate or invalid reservation");reservedStands.add(k);reservedFlights.add(key(x));return {...y,routeId:x.routeId,scheduled:x.scheduled,eta:x.eta};});
 return {occupied,reservations};
}
function suitable(s,model){
 const span=model?.wingspanM;
 // Unknown stand capacity is explicitly provisional; do not assume it fits an A380.
 if(s.maxWingspanM==null)return model?.icao!=="A388"&&model?.icao!=="B748";
 return Number.isFinite(span)&&span<=s.maxWingspanM;
}
export function selectStand(profile,airportId,aircraftId,eta,stands,occupied,reservations,departures=[],flightKey=null,now=eta){
 const model=getAircraft(profile.fleet.find(a=>a.id===aircraftId)?.modelId),pref=airportPreference(profile,airportId);
 if(!model)return null;
 const blocked=new Set(reservations.filter(r=>r.airportId===airportId&&key(r)!==flightKey).map(r=>r.stand.id));
 const available=(s)=>{const o=occupied.find(x=>x.airportId===airportId&&x.stand.id===s.id);if(!o||o.aircraftId===aircraftId)return true;
 return departures.some(f=>f.aircraftId===o.aircraftId&&f.origin.id===airportId&&f.departure>=now&&f.departure+BUFFER<=eta);};
 return (stands||[]).filter(s=>suitable(s,model)&&!blocked.has(s.id)&&available(s)).sort((a,b)=>Number(a.remote)-Number(b.remote)||Number(isPreferredStand(profile,airportId,b.id,pref))-Number(isPreferredStand(profile,airportId,a.id,pref))||Number(b.maxWingspanM!=null)-Number(a.maxWingspanM!=null)||a.label.localeCompare(b.label,undefined,{numeric:true}))[0]||null;
}
export function advanceGates(profile,previous,flights,until,standsByAirport,projected=[]){
 const enrich=x=>{const current=(standsByAirport[x.airportId]||[]).find(s=>s.id===x.stand.id);return {...x,stand:x.stand.position?x.stand:current?.position?{...x.stand,position:current.position,heading:current.heading,...(current.nodeId?{nodeId:current.nodeId}:{})}:x.stand};};
 const occupied=(previous.gateState?.occupied||[]).map(enrich),reservations=(previous.gateState?.reservations||[]).map(enrich);
 const all=new Map();for(const t of previous.tails||[])if(t.last)all.set(key(t.last),t.last);for(const f of flights)all.set(key(f),f);
 const records=[...all.values()].filter(f=>f.aircraftId!==null).map(f=>({...f,gates:f.gates?{...f.gates}:{departure:null,arrival:null,status:"pending"}}));
 const byKey=new Map(records.map(f=>[key(f),f])),departures=[...records,...projected.filter(f=>f.aircraftId!==null&&!byKey.has(key(f)))];
 const release=(id)=>{const i=occupied.findIndex(o=>o.aircraftId===id);return i<0?null:occupied.splice(i,1)[0];};
 const drop=f=>{const i=reservations.findIndex(r=>key(r)===key(f));if(i>=0)reservations.splice(i,1);};
 const reserve=(f,at,actual=false)=>{
  const airportId=f.destination.id,eta=f.arrival,old=reservations.find(r=>key(r)===key(f)),stands=standsByAirport[airportId]||[];
  // Keep the reservation unless its forecast release is no longer credible.
  const allowed=old&&selectStand(profile,airportId,f.aircraftId,actual?at:eta,[old.stand],occupied,reservations,actual?[]:departures,key(f),at);
  const stand=allowed||selectStand(profile,airportId,f.aircraftId,actual?at:eta,stands,occupied,reservations,actual?[]:departures,key(f),at);
  drop(f);
  if(!stand){f.gates.arrival=null;f.gates.status="unavailable";return;}
  f.gates.arrival=stand;f.gates.status=actual?"occupied":"reserved";
  if(actual){release(f.aircraftId);occupied.push({aircraftId:f.aircraftId,airportId,stand});}
  else reservations.push({aircraftId:f.aircraftId,airportId,stand,routeId:f.routeId,scheduled:f.scheduled,eta});
 };
 const seed=(a,at)=>{
  if(occupied.some(o=>o.aircraftId===a.id))return;
  const last=records.filter(f=>f.aircraftId===a.id&&f.departure<=at).sort((a,b)=>b.departure-a.departure)[0];
  if(last){if(last.arrival>at)return;if(last.gates.status==="released")return;if(last.gates.status==="occupied"&&last.gates.arrival){const stand=last.gates.arrival;if(!occupied.some(o=>o.airportId===last.destination.id&&o.stand.id===stand.id)&&!reservations.some(r=>r.airportId===last.destination.id&&r.stand.id===stand.id))occupied.push({aircraftId:a.id,airportId:last.destination.id,stand});return;}reserve(last,at,true);return;}
  const airportId=a.location.id,stand=selectStand(profile,airportId,a.id,at,standsByAirport[airportId],occupied,reservations,[],null,at);
  if(stand)occupied.push({aircraftId:a.id,airportId,stand});
 };
 const from=previous.cursor,events=[];
 for(const a of profile.fleet)if(a.acquiredAt<=from)seed(a,from);else if(a.acquiredAt<=until)events.push({at:a.acquiredAt,kind:0,a});
 for(const f of records){
  if(f.departure>from&&f.departure<=until)events.push({at:f.departure,kind:1,f});
  const check=Math.max(f.departure,f.arrival-LEAD);
  if(check>from&&check<=until)events.push({at:check,kind:2,f});
  if(f.arrival>from&&f.arrival<=until)events.push({at:f.arrival,kind:3,f});
 }
 // Simultaneous events: departures release first, arrivals before new reservations.
 const order={0:0,1:1,3:2,2:3};
 events.sort((a,b)=>a.at-b.at||order[a.kind]-order[b.kind]||(a.f?.arrival||0)-(b.f?.arrival||0)||(a.f?.aircraftId||a.a?.id||0)-(b.f?.aircraftId||b.a?.id||0));
 for(const e of events){const f=e.f;
  if(e.kind===0){seed(e.a,e.at);continue;}
  if(e.kind===1){const o=release(f.aircraftId);f.gates.departure=o?.airportId===f.origin.id?o.stand:null;for(const old of records)if(old.aircraftId===f.aircraftId&&old!==f&&old.gates.status==="occupied"&&old.arrival<=e.at)old.gates.status="released";}
  if(e.kind===2)reserve(f,e.at);
  if(e.kind===3)reserve(f,e.at,true);
 }
 // Recheck all inbound aircraft in ETA order, even after a wind change, reloaded cache or delayed release.
 for(const f of records.filter(f=>f.departure<=until&&f.arrival>until&&f.arrival-LEAD<=until).sort((a,b)=>a.arrival-b.arrival||a.aircraftId-b.aircraftId))reserve(f,until);
 for(const a of profile.fleet)if(a.acquiredAt<=until)seed(a,until);
 return {gateState:{occupied,reservations},byKey};
}
