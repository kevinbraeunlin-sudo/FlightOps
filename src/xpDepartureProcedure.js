// Connect exact local authoring evidence to the existing isolated POE
// departure planner. No fallback to a different gate, runway or manual route.
import {xpSourceNodeIndex} from './xplaneMandatoryTaxi.js';
import {stageXpPoeDeparture} from './xplanePoeGround.js';
import {xpStagedAircraftSupported} from './xpStagedAircraft.js';
import {surfaceRunwayAllowed} from './airportSurfacePolicy.js';
import {checkManualNativeHandoff} from './xpManualNativeHandoff.js';
export function resolveDepartureWaypoints(pack,map,draft,scope){
 if(draft==null)return null;
 if(map?.icao!==pack.code||draft.operational!==false||draft.status!=='draft'||draft.sourceSha!==map.sourceSha||draft.correctionKey!==map.correctionKey)throw Error('Preferred taxi waypoint draft needs revalidation for current airport source');
 if(!draft.scope||draft.scope.standId!==scope.standId||draft.scope.modelId!==scope.modelId||draft.scope.direction!=='departure'||draft.scope.runwayEnd!==scope.runwayEnd)throw Error('Preferred taxi waypoint scope mismatch');
 const index=xpSourceNodeIndex(pack),anchors=draft.anchors;
 if(!Array.isArray(anchors)||!anchors.length||anchors.length>100||new Set(anchors).size!==anchors.length||anchors.some(n=>!index.has(n)))throw Error('Unresolved or duplicate preferred taxi source node');
 return anchors.map(n=>index.get(n));
}
export function stageXpDepartureProcedure({pack,source,preview,map,standId,modelId,runwayEnd,manualDraft=null,waypointDraft=null}){
 const base={standId,modelId,runwayEnd,mode:manualDraft?'manual':'automatic',operational:false,productionReady:false};
 const fail=(reason,extra={})=>({...base,...extra,status:'blocked',reason});
 if(pack?.source!=='x-plane-apt.dat'||pack.eligibleForProduction!==false||map?.icao!==pack.code||map.operational!==false||!map.stands.some(s=>s.id===standId))return fail('Exact staged airport and stand required');
 if(!surfaceRunwayAllowed(pack,runwayEnd,modelId))return fail('Runway not permitted for this aircraft');
 let waypointNodeIds,local=null,departureTrials=null;
 try{
  waypointNodeIds=resolveDepartureWaypoints(pack,map,waypointDraft,{standId,modelId,runwayEnd});
  if(manualDraft){
   if(manualDraft.standId!==standId||manualDraft.modelId!==modelId||manualDraft.sourceSha!==map.sourceSha||manualDraft.correctionKey!==map.correctionKey)throw Error('Manual pushback draft identity mismatch');
   local=checkManualNativeHandoff({pack,source,preview,draft:manualDraft});
   if(local.status!=='local-native-pass')return fail(local.reason,{local});
   departureTrials=[{standId,networkEndNode:local.join.nativeNode,trial:local.trial,verified:false,departureOnly:true}];
  }
  if(!xpStagedAircraftSupported(modelId))return fail('Full native flight profile not activated for '+modelId,{local});
  const departure=stageXpPoeDeparture(pack,source,preview,{standId,modelId,runwayEnd,towerTrial:true,departureTrials,departureWaypointNodeIds:waypointNodeIds});
  if(departure.status!=='ready')return fail(departure.failures?.[0]?.reason??'No complete native departure path',{local,departure});
  if(waypointNodeIds!==null){
   let i=-1;
   for(const node of waypointNodeIds){i=departure.taxi.mappedNodes.indexOf(node,i+1);if(i<0)throw Error('Required taxi waypoint missing from selected route');}
  }
  return {...base,status:'staged-departure-ready',local,departure,waypointSourceNodes:waypointDraft?.anchors??[],nativeControllerVerified:true,forwardTaxiVerified:true};
 }catch(e){return fail(String(e?.message??e),{local});}
}
