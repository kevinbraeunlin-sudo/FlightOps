import {xpGate26TowException} from "./xplaneTowExceptions.js";
import {getAircraft} from "./aircraft.js";
import {aircraftCode,CODE_LIMITS} from "./standCodes.js";
// Reviewed, airport-scoped simulation restrictions. Preferences never
// override these rules. No taxiway clearance is inferred from OSM width or
// a similarly named way. Current NOTAM-to-OSM crosswalk is still incomplete.
const MMMX=Object.freeze({
 reference:"MMMX-GMC-1, AIRAC 09/16, 2016-08-18 (historical simulation baseline)",
 runwayModels:Object.freeze(["747-8","a380-800"]),
 runwayEnds:Object.freeze(["05R","23L"]),
 towBeforeSelfTaxi:Object.freeze(["33A","35A"]),
 // Exact directed way/edge rules will be populated only after chart crosswalk.
 edges:Object.freeze([])
});
export function airportSurfacePolicy(airport){
 const code=String(airport?.icao||airport?.ident||airport?.code||airport||"").toUpperCase();
 return code==="MMMX"?MMMX:null;
}
export function surfaceRunwayAllowed(airport,end,modelId){
 const p=airportSurfacePolicy(airport);
 return !p?.runwayModels.includes(modelId)||p.runwayEnds.includes(end);
}
export function requiredDepartureTow(airport,stand,modelId){
 const p=airportSurfacePolicy(airport),label=String(stand?.label||"").trim().toUpperCase().replace(/[-\s]/g,"").replace(/^T[12]GATE(?=\d)/,"");
 return !!p?.runwayModels.includes(modelId)&&p.towBeforeSelfTaxi.includes(label);
}
// Exact way ID with optional directed endpoint pair, model list and movement
// scope. Default restriction applies to both taxi and tow; towing is not an
// automatic exemption. "only" is an allowlist, "exclude" is a denylist.
export function surfaceEdgeRulesAllow(rules,edge,modelId,movement="taxi"){
 for(const r of rules||[]){
  if(r.wayId!==edge.wayId||r.from!=null&&r.from!==edge.from||r.to!=null&&r.to!==edge.to||r.movements?.length&&!r.movements.includes(movement))continue;
  const listed=r.modelIds?.includes(modelId)??false;
  if(r.mode==="only"&&!listed||r.mode==="exclude"&&listed)return false;
 }
 return true;
}
export function surfaceEdgeAllowed(data,edge,modelId,movement="taxi",context=null){
 if(data?.source==="x-plane-apt.dat"){
  const feature=data.features?.find(f=>f.id===edge.wayId);
  const limit=feature?.xpMaxCode,code=aircraftCode(getAircraft(modelId)?.wingspanM);
  // Unknown source clearance is not permission. Apply equally to taxi and tow.
  if(!Object.hasOwn(CODE_LIMITS,limit)||!code||CODE_LIMITS[code]>CODE_LIMITS[limit]&&!xpGate26TowException(data,edge,modelId,movement,context))return false;
 }
 return surfaceEdgeRulesAllow(airportSurfacePolicy(data)?.edges,edge,modelId,movement);
}
