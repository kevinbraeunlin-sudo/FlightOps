// Source-pinned authoring only; no clearance, no production dispatch.
import {buildNodeTaxiSegment,validateProgrammedSegment} from './programmedTaxi.js';
import {surfaceEdgeAllowed,surfaceRunwayAllowed} from './airportSurfacePolicy.js';
import {getAircraft} from './aircraft.js';
import {aircraftCode} from './standCodes.js';
import {distance} from './runwayPlanning.js';
export function previewXpWaypointDraft(preview,anchors,scope){
 if(preview?.operational!==false||!scope||!getAircraft(scope.modelId)||!aircraftCode(getAircraft(scope.modelId).wingspanM)||!['arrival','departure'].includes(scope.direction)||!preview.stands.some(s=>s.id===scope.standId)||!preview.runways.some(r=>r.name.split('/').includes(scope.runwayEnd)))throw Error('Select aircraft, stand, direction and runway');
 if(!surfaceRunwayAllowed(preview.icao,scope.runwayEnd,scope.modelId))throw Error('Runway not permitted for this aircraft');
 const nodes=new Map(preview.waypointNodes.map(n=>[n.id,n])),byNative=new Map(preview.waypointNodes.map(n=>[n.nativeId,n]));
 if(!Array.isArray(anchors)||anchors.length<2||anchors.length>100||new Set(anchors).size!==anchors.length||anchors.some(n=>!nodes.has(n)))throw Error('Select at least two distinct mapped taxiway nodes');
 const features=preview.edges.map(e=>({id:e.id,kind:'taxiway',ref:e.name,xpMaxCode:e.code,xpZones:e.zones,xpSourceNodes:[e.sourceFrom,e.sourceTo],nodeIds:[nodes.get(e.sourceFrom).nativeId,nodes.get(e.sourceTo).nativeId],area:false,oneway:e.oneway?'yes':'no'}));
 const graphNodes=Object.fromEntries(preview.waypointNodes.map(n=>[n.nativeId,{lat:n.lat,lon:n.lng}]));
 const graphEdges=features.map(f=>({wayId:f.id,kind:'taxiway',from:f.nodeIds[0],to:f.nodeIds[1],oneway:f.oneway,lengthM:distance({lat:graphNodes[f.nodeIds[0]].lat,lng:graphNodes[f.nodeIds[0]].lon},{lat:graphNodes[f.nodeIds[1]].lat,lng:graphNodes[f.nodeIds[1]].lon})*1852}));
 const data={source:'x-plane-apt.dat',code:preview.icao,eligibleForProduction:false,features:[...features,{kind:'runway',area:false,nodeIds:preview.waypointNodes.filter(n=>n.runway).map(n=>n.nativeId)}],graph:{nodes:graphNodes,edges:graphEdges}};
 const path=buildNodeTaxiSegment(data,anchors.map(n=>nodes.get(n).nativeId),{edgeAllowed:e=>surfaceEdgeAllowed(data,e,scope.modelId)});
 validateProgrammedSegment(path.segment,true);
 return {scope:{...scope},sourceSha:preview.sourceSha,correctionKey:preview.correctionKey,anchors:[...anchors],sourceNodes:path.nodes.map(n=>byNative.get(n).id),segments:path.segment.map(e=>({wayId:e.wayId,from:byNative.get(e.from).id,to:byNative.get(e.to).id})),distanceM:path.distanceM,runwayNodes:path.nodes.filter(n=>byNative.get(n).runway).map(n=>byNative.get(n).id),points:path.nodes.map(n=>byNative.get(n).point),status:'draft',operational:false};
}
function storageKey(p){if(!/^[A-Z][A-Z0-9]{3}$/.test(p?.icao||'')||!/^[a-f0-9]{40}$/.test(p?.sourceSha||''))throw Error('Invalid source identity');return 'flightops-xp-waypoint-drafts:'+p.icao+':'+p.sourceSha;}
const scopeKey=s=>JSON.stringify([s.standId,s.modelId,s.direction,s.runwayEnd]);
export function readXpWaypointDrafts(preview,storage=globalThis.localStorage){
 if(!storage)return [];
 const raw=JSON.parse(storage.getItem(storageKey(preview))??'[]');
 if(!Array.isArray(raw)||raw.length>100)throw Error('Invalid saved waypoint drafts');
 return raw.filter(r=>r?.scope&&Array.isArray(r.anchors));
}
export function saveXpWaypointDraft(preview,anchors,scope,storage=globalThis.localStorage){
 if(!storage)throw Error('Local storage unavailable');
 const draft=previewXpWaypointDraft(preview,anchors,scope),list=readXpWaypointDrafts(preview,storage).filter(r=>scopeKey(r.scope)!==scopeKey(scope));
 if(list.length>=100)throw Error('Waypoint draft limit reached');
 list.push(draft);storage.setItem(storageKey(preview),JSON.stringify(list));return list;
}
export function removeXpWaypointDraft(preview,scope,storage=globalThis.localStorage){
 if(!storage)throw Error('Local storage unavailable');
 const list=readXpWaypointDrafts(preview,storage).filter(r=>scopeKey(r.scope)!==scopeKey(scope));
 storage.setItem(storageKey(preview),JSON.stringify(list));return list;
}
