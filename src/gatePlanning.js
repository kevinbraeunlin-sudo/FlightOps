import {eddfPushbackV} from "./eddfFinalStands.js";
import {parkingSpurIndex,mappedParkingSpur,munichD3Access} from "./standLeadIn.js";
import {compareStandLottery,linkedDepartureStands} from "./standAssignment.js";
import {standCapacity,CODE_LIMITS,aircraftCode,standCodeAccepts,applyStandCodeOverrides} from "./standCodes.js";
import {mexicoStandCapacity} from "./mmmxStands.js";
import {sceneryStandCapacity} from "./standReference.js";
import {bearing} from "./runwayPlanning.js";
import {getAircraft} from "./aircraft.js";
import {adjacentStandConflict} from "./standConflicts.js";
import {airportPreference,isPreferredStand,standDeparturePreference,gateProfileStands,routeArrivalGateRestricted,aircraftStandAllowed,aircraftGateRule} from "./airportPreferences.js";
import {MIN,flightKey as key} from "./dispatchConstants.js";
const LEAD=20*MIN,BUFFER=2*MIN;
const validId=n=>Number.isSafeInteger(n)&&n>0;
const validTime=n=>Number.isSafeInteger(n)&&n>=Date.UTC(2000,0,1)-1&&n<=Date.UTC(2100,0,3);
const validPoint=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
// A parking-position way normally includes the lead-in line. Its taxi junction is NOT the stand.
const metres=(a,b)=>{const x=(a.lng-b.lng)*111320*Math.cos((a.lat+b.lat)*Math.PI/360),y=(a.lat-b.lat)*110574;return Math.hypot(x,y);};
const coord=p=>({lat:p.lat,lng:p.lon});
function segmentDistance(p,a,b){
 const scale=111320*Math.cos(p.lat*Math.PI/180),ax=(a.lng-p.lng)*scale,ay=(a.lat-p.lat)*110574,bx=(b.lng-p.lng)*scale,by=(b.lat-p.lat)*110574,dx=bx-ax,dy=by-ay;
 const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/Math.max(1e-12,dx*dx+dy*dy)));
 return Math.hypot(ax+t*dx,ay+t*dy);
}
function standPosition(data,f,taxiSegments,terminalSegments,spurIndex,airportCode){
 const graph=data.graph,ids=graph?.positions?.find(p=>p.featureId===f.id)?.connectedNodeIds||[],points=f.geometry.map(coord);
 const mapPosition=points[Math.floor(points.length/2)];
 const info={parkingVersion:2,...(validPoint(mapPosition)?{mapPosition}:{}),terminalNear:false};
 if(points.some(p=>!validPoint(p)))return info;
 if(["EDDF","MMMX"].includes(String(airportCode).toUpperCase())&&f.simulationPushback){
  const t=f.simulationPushback,accessPath=t.path.map(coord),position=accessPath[0];
  if(accessPath.length<2||!graph.nodes[t.nodeId]||taxiSegments.some(([a,b])=>segmentDistance(position,a,b)<8))return info;
  return {...info,position,mapPosition:position,heading:(bearing(position,accessPath[1])+180)%360,nodeId:t.nodeId,accessPath,terminalNear:terminalSegments.some(([a,b])=>segmentDistance(position,a,b)<=100),requiresPushback:true};
 }
 if(String(airportCode).toUpperCase()==="EDDF"&&/^V\s*\d+[A-Z]?$/i.test(f.ref||f.name||"")){
  const t=f.simulationThrough;if(!t)return info;
  const accessPath=t.departurePath.map(coord),arrivalAccessPath=t.arrivalPath.map(coord),position=accessPath[0],heading=bearing(position,accessPath[1]);
  const incoming=bearing(arrivalAccessPath[1],position),diff=Math.abs((heading-incoming+540)%360-180);
  if(diff>5||!graph.nodes[t.arrivalNodeId]||!graph.nodes[t.departureNodeId]||taxiSegments.some(([a,b])=>segmentDistance(position,a,b)<8))return info;
  return {...info,position,mapPosition:position,heading,nodeId:t.departureNodeId,accessPath,arrivalNodeId:t.arrivalNodeId,arrivalAccessPath,driveThrough:true,provisionalThrough:!!t.provisional};
 }
 const spur=mappedParkingSpur(data,f,spurIndex);
 if(spur){const accessPath=spur.accessPath,position=accessPath[0];
  if(metres(position,accessPath.at(-1))<8||taxiSegments.some(([a,b,e])=>!spur.used.has(e)&&segmentDistance(position,a,b)<8))return info;
  return {...info,position,heading:(bearing(position,accessPath[1])+180)%360,nodeId:spur.nodeId,accessPath,terminalNear:terminalSegments.some(([a,b])=>segmentDistance(position,a,b)<=100),mapPosition:position};
 }
 // Only a clearly mapped lead-in, with one endpoint on a taxi node and a separate dead-end, is spawnable.
 // Stand nodes lacking explicit lead-in and ways without an unambiguous end remain informational.
 if(points.length<2||points.length>200||f.area||ids.length!==1||f.nodeIds?.length!==points.length)return info;
 const join=ids[0],first=f.nodeIds[0]===join,last=f.nodeIds.at(-1)===join;
 if(first===last)return info;
 const accessPath=first?[...points].reverse():points,position=accessPath[0];
 const length=accessPath.slice(1).reduce((s,p,i)=>s+metres(accessPath[i],p),0);
 if(length<8||length>200||metres(position,accessPath.at(-1))<8||taxiSegments.some(([a,b])=>segmentDistance(position,a,b)<8))return info;
 // Proximity is only a preference, not a verified terminal/gate or jetbridge classification.
 const terminalNear=terminalSegments.some(([a,b])=>segmentDistance(position,a,b)<=100);
 return {...info,position,heading:(bearing(position,accessPath[1])+180)%360,nodeId:join,accessPath,terminalNear,mapPosition:position};
}
export function standCatalog(data,airportCode=data?.code||data?.icao,profile=null){
 const features=data?.features||[],graph=data?.graph;
 const taxiSegments=(graph?.edges||[]).filter(e=>["taxiway","taxilane","runway"].includes(e.kind)&&graph.nodes[e.from]&&graph.nodes[e.to]).map(e=>[coord(graph.nodes[e.from]),coord(graph.nodes[e.to]),e]);
 const terminalSegments=features.filter(f=>f.kind==="terminal").flatMap(f=>f.geometry.slice(1).map((b,i)=>[coord(f.geometry[i]),coord(b)]));
 const spurIndex=parkingSpurIndex(data||{}),byLabel=new Map(),capacities=new Map((data?.standCapacities||[]).map(e=>[e.featureId,e]));
 // OSM can name the stop node and leave its connected lead-in way unnamed.
 // Use only an exact shared dead-end node, never a nearby gate or taxiway name.
 const namedNodes=new Map();
 for(const f of features)if(f.kind==="parking_position"&&f.id.startsWith("node/")&&f.nodeIds?.length===1&&(f.ref?.trim()||f.name?.trim()))namedNodes.set(f.nodeIds[0],f);
 for(const f of features){if(f.kind!=="parking_position"||!f.geometry?.length||f.simulationConnectorOnly===true&&String(airportCode).toUpperCase()==="MMMX")continue;
 // Shared A26/A28 guide line is not a third independent parking stand.
 if(String(airportCode).toUpperCase()==="EDDF"&&f.id==="way/542816769"&&f.ref==="A26 A28")continue;
 const geometry=standPosition(data,f,taxiSegments,terminalSegments,spurIndex,airportCode);
 const deadEnd=geometry.position&&f.nodeIds?.length>1?(f.nodeIds[0]===geometry.nodeId?f.nodeIds.at(-1):f.nodeIds[0]):null;
 // Labels and taxi eligibility are independent: even an ambiguous lead-in
 // can have an exact named endpoint. Never make it routable by naming it.
 const endpoints=f.nodeIds?.length>1?[f.nodeIds[0],f.nodeIds.at(-1)]:[];
 const endpointNames=endpoints.map(id=>namedNodes.get(id)).filter(Boolean);
 const named=!(f.ref?.trim()||f.name?.trim())?(deadEnd!=null?namedNodes.get(deadEnd)||null:endpointNames.length===1?endpointNames[0]:null):null;
 const ref=f.ref?.trim()||f.name?.trim()||named?.ref?.trim()||named?.name?.trim()||"";
 const label=(ref||f.id).slice(0,160);
 const stand={id:f.id,label,remote:f.remote===true||named?.remote===true,...standCapacity(airportCode,ref,f.maxWingspanM??named?.maxWingspanM,capacities.get(f.id)||capacities.get(named?.id)||mexicoStandCapacity(airportCode,f)||sceneryStandCapacity(airportCode,ref?{...f,ref}:f)),...geometry};
 const resolved=munichD3Access(data,stand,airportCode),old=byLabel.get(label),score=s=>Number(!!s.position)*2+Number(s.terminalNear);
 if(!old||score(resolved)>score(old))byLabel.set(label,resolved);
 }return applyStandCodeOverrides([...byLabel.values()],profile,data?.airportId);
}
export function validateStand(s,{allowXpArrival=false}={}){
 if(s==null)return null;
 const xp=allowXpArrival&&s.xpArrivalOnly===true&&typeof s.id==="string"&&/^xp-stand\/(0|[1-9][0-9]{0,4})$/.test(s.id);
 if(typeof s.id!=="string"||!xp&&! /^(?:node|way)\/[1-9][0-9]{0,15}$/.test(s.id)||typeof s.label!=="string"||!s.label||s.label.length>160||typeof s.remote!=="boolean"||!(s.maxWingspanM===null||Number.isFinite(s.maxWingspanM)&&s.maxWingspanM>0&&s.maxWingspanM<=200))throw Error("Invalid stand");
 if(s.position!=null&&(!validPoint(s.position)||!Number.isFinite(s.heading)||s.heading<0||s.heading>=360||s.nodeId!=null&&!validId(s.nodeId)))throw Error("Invalid stand position");
 if(s.standCode!=null&&!Object.hasOwn(CODE_LIMITS,s.standCode)||s.capacitySource!=null&&!["ifatc-simulation","vatsim-simulation","published-pack","owner-reported","manual","scenery-reference"].includes(s.capacitySource)||s.capacityCatalog!=null&&typeof s.capacityCatalog!=="boolean"||s.capacityReference!=null&&(typeof s.capacityReference!=="string"||s.capacityReference.length>500))throw Error("Invalid stand capacity metadata");
 if(s.parkingVersion!=null&&s.parkingVersion!==2)throw Error("Invalid parking geometry version");
 if(s.accessPath!=null&&(!Array.isArray(s.accessPath)||s.accessPath.length<2||s.accessPath.length>200||s.accessPath.some(p=>!validPoint(p))||!s.position||metres(s.position,s.accessPath[0])>.1||!validId(s.nodeId)))throw Error("Invalid parking lead-in");
 if(s.xpArrivalOnly!=null&&(!xp||!s.accessPath?.length||s.parkingVersion!==2||s.driveThrough||s.requiresPushback))throw Error("Invalid staged arrival-only stand");
 if(s.requiresPushback!=null&&(s.requiresPushback!==true||s.driveThrough||!s.accessPath?.length||!s.position))throw Error("Invalid pushback stand flag");
 if(s.driveThrough!=null&&s.driveThrough!==true)throw Error("Invalid drive-through flag");
 if(s.driveThrough&&(!s.position||s.parkingVersion!==2||!s.accessPath?.length||!validId(s.arrivalNodeId)||s.arrivalNodeId===s.nodeId||!Array.isArray(s.arrivalAccessPath)||s.arrivalAccessPath.length<2||s.arrivalAccessPath.length>200||s.arrivalAccessPath.some(p=>!validPoint(p))||metres(s.position,s.arrivalAccessPath[0])>.1||Math.abs((bearing(s.arrivalAccessPath[1],s.position)-s.heading+540)%360-180)>5||Math.abs((bearing(s.position,s.accessPath[1])-s.heading+540)%360-180)>5||typeof s.provisionalThrough!=="boolean"))throw Error("Invalid drive-through geometry");
 return {id:s.id,label:s.label,remote:s.remote,maxWingspanM:s.maxWingspanM,...(xp?{xpArrivalOnly:true}:{}),...(s.requiresPushback?{requiresPushback:true}:{}),...(s.driveThrough?{driveThrough:true,provisionalThrough:s.provisionalThrough,arrivalNodeId:s.arrivalNodeId,arrivalAccessPath:s.arrivalAccessPath.map(p=>({lat:p.lat,lng:p.lng}))}:{}),...(s.standCode?{standCode:s.standCode}:{}),...(s.capacitySource?{capacitySource:s.capacitySource}:{}),...(s.capacityReference?{capacityReference:s.capacityReference}:{}),...(s.capacityCatalog?{capacityCatalog:true}:{}),...(s.parkingVersion===2?{parkingVersion:2,terminalNear:!!s.terminalNear,...(s.accessPath?{accessPath:s.accessPath.map(p=>({lat:p.lat,lng:p.lng}))}:{})}:{}),...(s.position?{position:{lat:s.position.lat,lng:s.position.lng},heading:s.heading,...(s.nodeId!=null?{nodeId:s.nodeId}:{})}:{})};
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
export function suitable(s,model,allowUnknown=false){
 if(s.parkingVersion===2&&!s.position)return false;
 return standCapacitySuitable(s,model,allowUnknown);
}
// A configuration allowlist describes capacity/policy, not a verified taxi path.
export function standCapacitySuitable(s,model,allowUnknown=false){
 const span=model?.wingspanM;
 // Unknown stand capacity is explicitly provisional; do not assume it fits an A380.
 if(s.standCode&&!standCodeAccepts(s.standCode,aircraftCode(span)))return false;
 if(s.maxWingspanM==null){if(s.standCode)return true; return allowUnknown||!["D","E","F"].includes(aircraftCode(span))&&model?.icao!=="A388"&&model?.icao!=="B748";}
 return Number.isFinite(span)&&span<=s.maxWingspanM;
}
// Shared typed-gate policy. A saved explicit allowlist approves missing
// capacity metadata, never a known smaller code/span or missing geometry.
// Legacy auto-assignment can retain its historical unknown-capacity policy.
export function configuredStandCapacity(profile,airportId,modelId,standId){
 return aircraftGateRule(profile,airportId,modelId)?.standIds.includes(standId)===true;
}
export function standTypeCompatibility(profile,airportId,modelId,stand,allowUnknown=false){
 const model=getAircraft(modelId);
 if(!stand||!model||!Number.isFinite(model.wingspanM))return {ok:false,reason:"missing"};
 if(!aircraftStandAllowed(profile,airportId,modelId,stand.id))return {ok:false,reason:"not configured"};
 const configured=configuredStandCapacity(profile,airportId,modelId,stand.id);
 const known=!!stand.standCode||stand.maxWingspanM!=null;
 if(!standCapacitySuitable(stand,model,allowUnknown||configured))return {ok:false,reason:known?"capacity too small":"capacity unverified",configured};
 return {ok:true,reason:known?"capacity verified":configured?"configured for aircraft type":"provisional capacity",configured};
}
export function selectStand(profile,airportId,aircraftId,eta,stands,occupied,reservations,departures=[],flightKey=null,now=eta,routeId=null,operatingStands=[],allocationKey=null){
 const aircraft=profile.fleet.find(a=>a.id===aircraftId),model=getAircraft(aircraft?.modelId),allowUnknown=true,pref=airportPreference(profile,airportId);
 if(!model)return null;
 const preferred=new Set(gateProfileStands(profile,airportId,routeId,"arrival")),flowPreferred=new Set(operatingStands),following=new Set(linkedDepartureStands(profile,airportId,routeId,aircraft.modelId,eta));
 const restricted=routeArrivalGateRestricted(profile,airportId,routeId);
 const seed=airportId+":"+aircraftId+":"+(allocationKey??flightKey??(routeId==null?aircraft.acquiredAt:routeId+":"+eta));
 const modelFor=o=>getAircraft(profile.fleet.find(a=>a.id===o.aircraftId)?.modelId);
 const available=s=>!adjacentStandConflict(s,model,reservations,airportId,modelFor,r=>key(r)===flightKey)&&!adjacentStandConflict(s,model,occupied,airportId,modelFor,o=>o.aircraftId===aircraftId||departures.some(f=>f.aircraftId===o.aircraftId&&f.origin.id===airportId&&f.departure>=now&&f.departure+BUFFER<=eta));
 return (stands||[]).filter(s=>(!restricted||preferred.has(s.id))&&standTypeCompatibility(profile,airportId,aircraft.modelId,s,allowUnknown).ok&&(s.parkingVersion!==2||!!s.position)&&available(s)).sort((a,b)=>Number(preferred.has(b.id))-Number(preferred.has(a.id))||Number(following.has(b.id))-Number(following.has(a.id))||Number(flowPreferred.has(b.id))-Number(flowPreferred.has(a.id))||Number(isPreferredStand(profile,airportId,b.id,pref))-Number(isPreferredStand(profile,airportId,a.id,pref))||Number(b.terminalNear===true)-Number(a.terminalNear===true)||Number(a.remote)-Number(b.remote)||compareStandLottery(a,b,seed))[0]||null;
}
export function initialStandOrientation(profile,airportId,stand){if(!stand?.requiresPushback&&stand?.accessPath?.length&&standDeparturePreference(profile,airportId,stand.id).mode==="rollout")return {...stand,heading:bearing(stand.accessPath[0],stand.accessPath[1])};return stand;}
// Shared initial parking allocation. No flight prediction or movement authority.
// Preserve existing preference, lottery, orientation and adjacency checks.
export function allocateInitialStand(profile,aircraft,at,standsByAirport,occupied,reservations=[],standEligible=null,{allowXpArrival=false}={}){
 if(aircraft.acquiredAt>at||occupied.some(o=>o.aircraftId===aircraft.id))return null;
 const airportId=aircraft.location.id;
 const oriented=(standsByAirport[airportId]||[]).map(s=>initialStandOrientation(profile,airportId,s));
 const stand=selectStand(profile,airportId,aircraft.id,at,standEligible?oriented.filter(s=>standEligible(airportId,s,aircraft.modelId,aircraft.id)):oriented,occupied,reservations,[],null,at);
 return stand?{aircraftId:aircraft.id,airportId,stand:validateStand(initialStandOrientation(profile,airportId,stand),{allowXpArrival:allowXpArrival&&typeof standEligible==="function"})}:null;
}
export function initialStandOccupancy(profile,at,standsByAirport){
 const occupied=[];
 // Preserve legacy fleet ordering for identical initial allocations.
 for(const aircraft of profile.fleet||[]){
  const entry=allocateInitialStand(profile,aircraft,at,standsByAirport,occupied);
  if(entry)occupied.push(entry);
 }
 return occupied;
}
export function advanceGates(profile,previous,flights,until,standsByAirport,projected=[],standEligible=null){
 const tailsById=new Map((previous.tails||[]).map(t=>[t.id,t]));
 const mappedArrivals=new Set(flights.filter(f=>f.groundArrival&&!f.groundArrival.blocked).map(key));
 const currentStand=x=>(standsByAirport[x.airportId]||[]).find(s=>s.id===x.stand.id);
 const enrich=x=>{if(x.routeId&&mappedArrivals.has(key(x)))return x;const current=currentStand(x);if(x.stand.parkingVersion===2&&x.stand.position){if(!current)return x;const {standCode,capacitySource,capacityReference,capacityCatalog,...geometry}=x.stand;return {...x,stand:validateStand({...geometry,label:current.label,...(current.standCode?{standCode:current.standCode,capacitySource:current.capacitySource}:{}),...(current.capacityReference?{capacityReference:current.capacityReference}:{}),...(current.capacityCatalog?{capacityCatalog:true}:{}),maxWingspanM:current.maxWingspanM??x.stand.maxWingspanM})};}if(current?.parkingVersion===2)return {...x,stand:validateStand(current)};return {...x,stand:x.stand.position?x.stand:current?.position?{...x.stand,position:current.position,heading:current.heading,...(current.nodeId?{nodeId:current.nodeId}:{})}:x.stand};};
 const oldOccupied=previous.gateState?.occupied||[];
 const occupied=oldOccupied.filter(x=>{const last=tailsById.get(x.aircraftId)?.last,current=currentStand(x);return !(x.stand.parkingVersion!==2&&current?.parkingVersion===2&&!current.position&&!last);}).map(x=>{const y=enrich(x),last=tailsById.get(x.aircraftId)?.last;return !last?{...y,stand:initialStandOrientation(profile,y.airportId,y.stand)}:y;}),reservations=(previous.gateState?.reservations||[]).map(enrich);
 const all=new Map();for(const t of previous.tails||[])if(t.last)all.set(key(t.last),t.last);for(const f of flights)all.set(key(f),f);
 const records=[...all.values()].filter(f=>f.aircraftId!==null).map(f=>({...f,gates:f.gates?{...f.gates}:{departure:null,arrival:null,status:"pending"}}));
 const recordsByTail=new Map();for(const f of records){let rows=recordsByTail.get(f.aircraftId);if(!rows){rows=[];recordsByTail.set(f.aircraftId,rows);}rows.push(f);}
 for(const rows of recordsByTail.values())rows.sort((a,b)=>b.departure-a.departure);
 const byKey=new Map(records.map(f=>[key(f),f])),departures=[...records,...projected.filter(f=>f.aircraftId!==null&&!byKey.has(key(f)))];
 const release=(id)=>{const i=occupied.findIndex(o=>o.aircraftId===id);return i<0?null:occupied.splice(i,1)[0];};
 const drop=f=>{const i=reservations.findIndex(r=>key(r)===key(f));if(i>=0)reservations.splice(i,1);};
 const reserve=(f,at,actual=false)=>{
  const airportId=f.destination.id,eta=f.arrival,old=reservations.find(r=>key(r)===key(f));
  if(f.groundArrival){drop(f);if(f.groundArrival.blocked){f.gates.arrival=null;f.gates.status="unavailable";return;}const saved=f.groundArrival.stand;f.gates.arrival=saved;f.gates.status=actual?"occupied":"reserved";if(actual){release(f.aircraftId);occupied.push({aircraftId:f.aircraftId,airportId,stand:saved});}else reservations.push({aircraftId:f.aircraftId,airportId,stand:saved,routeId:f.routeId,scheduled:f.scheduled,eta});return;}
  const modelId=profile.fleet.find(a=>a.id===f.aircraftId)?.modelId,catalog=standsByAirport[airportId]||[],stands=standEligible?catalog.filter(s=>standEligible(airportId,s,modelId,f.aircraftId)):catalog;
  // Keep the reservation unless its forecast release is no longer credible.
  const allowed=old&&(!standEligible||standEligible(airportId,old.stand,modelId,f.aircraftId))&&selectStand(profile,airportId,f.aircraftId,actual?at:eta,[old.stand],occupied,reservations,actual?[]:departures,key(f),at,f.routeId);
  const stand=allowed||selectStand(profile,airportId,f.aircraftId,actual?at:eta,stands,occupied,reservations,actual?[]:departures,key(f),at,f.routeId);
  drop(f);
  if(!stand){f.gates.arrival=null;f.gates.status="unavailable";return;}
  const saved=validateStand(stand);f.gates.arrival=saved;f.gates.status=actual?"occupied":"reserved";
  if(actual){release(f.aircraftId);occupied.push({aircraftId:f.aircraftId,airportId,stand:saved});}
  else reservations.push({aircraftId:f.aircraftId,airportId,stand:saved,routeId:f.routeId,scheduled:f.scheduled,eta});
 };
 const seed=(a,at)=>{
  if(occupied.some(o=>o.aircraftId===a.id))return;
  const last=(recordsByTail.get(a.id)||[]).find(f=>f.departure<=at);
  if(last){if(last.arrival>at||last.groundArrival?.blocked)return;if(last.gates.status==="released")return;if(last.gates.status==="occupied"&&last.gates.arrival){const stand=last.gates.arrival;if(!occupied.some(o=>o.airportId===last.destination.id&&o.stand.id===stand.id)&&!reservations.some(r=>r.airportId===last.destination.id&&r.stand.id===stand.id))occupied.push({aircraftId:a.id,airportId:last.destination.id,stand});return;}reserve(last,at,true);return;}
  const entry=allocateInitialStand(profile,a,at,standsByAirport,occupied,reservations,standEligible);
  if(entry)occupied.push(entry);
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
  if(e.kind===1){const o=release(f.aircraftId);f.gates.departure=o?.airportId===f.origin.id?o.stand:null;for(const old of recordsByTail.get(f.aircraftId)||[])if(old!==f&&old.gates.status==="occupied"&&old.arrival<=e.at)old.gates.status="released";}
  if(e.kind===2)reserve(f,e.at);
  if(e.kind===3)reserve(f,e.at,true);
 }
 // Recheck all inbound aircraft in ETA order, even after a wind change, reloaded cache or delayed release.
 for(const f of records.filter(f=>f.departure<=until&&f.arrival>until&&f.arrival-LEAD<=until).sort((a,b)=>a.arrival-b.arrival||a.aircraftId-b.aircraftId))reserve(f,until);
 for(const a of profile.fleet)if(a.acquiredAt<=until)seed(a,until);
 return {gateState:{occupied,reservations},byKey};
}

// Explicit initial placement / simulated ground reposition only; not a taxi instruction.
export function assignParkedStand(profile,dispatch,at,airportId,aircraftId,standId,stands){
 const a=profile.fleet.find(x=>x.id===aircraftId),tail=dispatch?.tails.find(x=>x.id===aircraftId),last=tail?.last;
 if(!a||!tail||a.acquiredAt>at||tail.location.id!==airportId||tail.readyAt>at||last&&(last.arrival>at||last.groundArrival?.blocked))throw Error("Aircraft must be parked and available at this airport");
 const stand=initialStandOrientation(profile,airportId,stands?.find(s=>s.id===standId));
 if(!stand||!aircraftStandAllowed(profile,airportId,a.modelId,standId)||!stand.position||stand.parkingVersion!==2||!suitable(stand,getAircraft(a.modelId),true))throw Error("Stand has no verified mapped lead-in or is incompatible");
 const state=dispatch.gateState||{occupied:[],reservations:[]};
 const model=getAircraft(a.modelId),modelFor=o=>getAircraft(profile.fleet.find(x=>x.id===o.aircraftId)?.modelId);
 if(adjacentStandConflict(stand,model,state.occupied,airportId,modelFor,o=>o.aircraftId===aircraftId)||adjacentStandConflict(stand,model,state.reservations,airportId,modelFor))throw Error("Stand occupied, reserved or blocked by adjacent aircraft");
 return {...dispatch,gateState:{...state,occupied:[...state.occupied.filter(o=>o.aircraftId!==aircraftId),{aircraftId,airportId,stand:validateStand(initialStandOrientation(profile,airportId,stand))}]}};
}

// The completed mapped arrival is an immutable on-block position, independent of flight history,
// route existence, map cache, or turnaround duration. Existing manual parking takes priority.
// Also used for the seconds between actual on-block and the next persisted dispatcher checkpoint.
export function reconcileOnBlock(gateState,tails,at){
 let occupied=[...(gateState?.occupied||[])],reservations=[...(gateState?.reservations||[])],changed=false;
 for(const t of tails||[]){
  const f=t.last,g=f?.groundArrival,stand=g?.stand;
  if(!f||f.arrival>at||g?.blocked||!stand?.position||f.destination.id!==t.location.id||f.gates?.status==="released")continue;
  const airportId=f.destination.id,own=occupied.find(o=>o.aircraftId===t.id);
  if(own?.airportId===airportId&&own.stand.position)continue;
  const flightKey=key(f);
  if(occupied.some(o=>o.aircraftId!==t.id&&o.airportId===airportId&&o.stand.id===stand.id)||reservations.some(r=>key(r)!==flightKey&&r.airportId===airportId&&r.stand.id===stand.id))continue;
  occupied=occupied.filter(o=>o.aircraftId!==t.id);
  occupied.push({aircraftId:t.id,airportId,stand});
  reservations=reservations.filter(r=>key(r)!==flightKey);
  changed=true;
 }
 return changed?{occupied,reservations}:gateState;
}
