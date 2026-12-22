import {auditXpGate26Sequence} from "./xplaneGate26Trial.js";
import {auditXpHeavyStandRays,auditXpCurvedHeavyPushbacks} from "./xplanePushbackTrial.js";
import {applyXpCorrections,MMMX_HEAVY_STANDS} from "./xplaneCorrections.js";
import {CODE_LIMITS} from "./standCodes.js";
import {previewMMMX} from "./xplanePreview.js";
import {buildGroundGraph,INFRA_TYPES,INFRA_SCHEMA,queryRadius} from "./airportInfrastructure.js";
// Staging adapter only. Never publish or cache as an operational airport.
export function stageXpInfrastructure(source,airport,now=Date.now()){
 const code=source?.metadata?.icao_id||source?.metadata?.icao_code||source?.ident;
 if(source?.schema!==1||source.source!=="x-plane-apt.dat"||![1130,1200].includes(source.format)||code!==(airport.icao||airport.ident)||!Number.isSafeInteger(airport.id)||airport.id<=0||!Number.isFinite(airport.lat)||!Number.isFinite(airport.lng)||!Number.isFinite(now))throw Error("Invalid X-Plane airport identity");
 const nodes=new Map(),features=[];
 const point=c=>{if(!Array.isArray(c)||c.length!==2||!c.every(Number.isFinite)||Math.abs(c[0])>180||Math.abs(c[1])>90)throw Error("Invalid source coordinate");return {lat:c[1],lon:c[0]};};
 for(const n of source.nodes){if(!Number.isSafeInteger(n.id)||n.id<0||nodes.has(n.id))throw Error("Invalid source node");nodes.set(n.id,{id:nodes.size+1,p:point(n.coordinates)});}
 for(const [i,e] of source.edges.entries()){
  const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b||a===b||!["taxiway","runway"].includes(e.kind)||typeof e.oneway!=="boolean")throw Error("Invalid source edge");
  features.push({id:"xp-edge/"+i,kind:e.kind,ref:e.name||"",name:e.name||"",surface:"",area:false,geometry:[a.p,b.p],nodeIds:[a.id,b.id],oneway:e.oneway?"yes":"no",xpMaxCode:e.maxCode??null,...(Object.hasOwn(e,'sourceMaxCode')?{xpSourceMaxCode:e.sourceMaxCode,xpCapacityProvenance:e.capacityProvenance}:{}),xpZones:e.zones||[],xpSourceNodes:[e.from,e.to]});
 }
 // Group exact named runway chains; no nearest-node snapping.
 const runwayGroups=[],holdingCandidates=[];
 for(const [i,r] of source.runways.entries()){
  const names=r.ends.map(e=>e.ident),matches=features.filter(f=>f.kind==="runway"&&[names.join("/"),[...names].reverse().join("/")].includes(f.ref));
  const adj=new Map();for(const f of matches)for(const [a,b] of [f.nodeIds,[...f.nodeIds].reverse()]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);}
  const ends=[...adj].filter(([,v])=>v.length===1).map(([k])=>k);
  if(ends.length!==2||[...adj.values()].some(v=>v.length>2))throw Error("Invalid runway chain "+names.join("/"));
  const path=[ends[0]];while(path.length<=adj.size){const next=adj.get(path.at(-1)).find(n=>n!==path.at(-2));if(next===undefined)break;if(path.includes(next))throw Error("Cyclic runway chain");path.push(next);}
  if(path.length!==adj.size)throw Error("Disconnected runway chain");
  const byId=new Map([...nodes.values()].map(n=>[n.id,n.p])),start=point(r.ends[0].coordinates),distance=p=>(p.lat-start.lat)**2+(p.lon-start.lon)**2;
  if(distance(byId.get(path[0]))>distance(byId.get(path.at(-1))))path.reverse();
  const id="xp-runway/"+i,group={id,kind:"runway",ref:names.join("/"),name:names.join("/"),area:false,geometry:path.map(n=>byId.get(n)),nodeIds:path,oneway:"no",xpWidthM:r.widthM};
  // Keep original edge directions in graph; grouped feature is for runway lookup.
  runwayGroups.push(group);
  const runwayNodes=new Set(path),taxi=features.filter(f=>f.kind==="taxiway");
  for(const f of taxi){
   const zones=f.xpZones.filter(z=>z.runways.some(n=>names.includes(n)));
   if(!zones.length)continue;
   for(const n of f.nodeIds){
    if(runwayNodes.has(n))continue;
    const adjacent=taxi.filter(t=>t.nodeIds.includes(n));
    if(adjacent.some(t=>!t.xpZones.some(z=>z.runways.some(k=>names.includes(k)))))holdingCandidates.push({runwayId:id,nodeId:n,wayId:f.id,zones,verified:false});
   }
  }
 }
 for(const [i,s] of source.stands.entries())features.push({id:"xp-stand/"+i,kind:"parking_position",ref:s.name,name:s.name,geometry:[point(s.coordinates)],nodeIds:[],area:false,oneway:"",remote:s.kind!=="gate",xpHeading:s.headingTrue,xpMaxCode:s.maxCode??null,...(s.capacityCorrectionId?{xpSourceMaxCode:s.sourceMaxCode,xpCapacityCorrectionId:s.capacityCorrectionId}:{}),xpOperation:s.operation,xpAirlines:s.airlines||[],xpConnection:"unverified"});
 // Reuse existing screened MMMX diagnostic paths, never infer a live stand link.
 const xpStandAccess=[],xpStandEvidence=[];let xpHeavyAccess=[],xpCurvedHeavyAccess=[],mmmxPreview=null;
 if(code==="MMMX"){
  const preview=mmmxPreview=previewMMMX(source,airport.id);
  xpHeavyAccess=auditXpHeavyStandRays(source,preview.pavement,preview.runways,MMMX_HEAVY_STANDS);
  xpCurvedHeavyAccess=auditXpCurvedHeavyPushbacks(source,preview.pavement,preview.runways,MMMX_HEAVY_STANDS);
  for(const trial of preview.pushbackTrials){
   const stand=features.find(f=>f.kind==="parking_position"&&f.id==="xp-stand/"+trial.standIndex&&f.ref===trial.name);
   if(!stand)continue;
   xpStandAccess.push({standId:stand.id,sourceName:stand.ref,trial,networkEndNode:nodes.get(trial.taxiOut?.networkEndNode)?.id??null,verified:false,departureOnly:true});
   stand.xpConnection="departure-candidate";
  }
  const markCandidates=new Map(preview.groundTrial.candidates.map(c=>[c.standIndex,c]));
  const pushes=new Map(preview.pushbackTrials.map(c=>[c.standIndex,c]));
  for(const [index,s] of source.stands.entries()){
   const f=features.find(f=>f.id==="xp-stand/"+index),inspection=preview.stands[index]?.audit,mark=markCandidates.get(index),push=pushes.get(index);
   if(!f||f.ref!==s.name||!inspection)throw Error("Stand evidence identity mismatch");
   xpStandEvidence.push({standId:f.id,sourceName:s.name,sourceKind:s.kind,sourceCode:s.sourceMaxCode??s.maxCode,effectiveCode:s.maxCode,sourceIndex:index,nearestMarkingM:inspection.nearestMarkingM,nearestTaxiM:inspection.nearestTaxiM,nearestCompatibleTaxiM:inspection.nearestCompatibleTaxiM,markingNearby:inspection.markingNearby,markingCandidate:mark?{...mark,nativeEndNode:nodes.get(mark.networkEndNode)?.id??null}:null,pushbackCandidate:!!push,alignedPushback:!!push?.aligned,diagnosticHandoff:!!push?.taxiOut,operational:false});
  }
 }
 const counts=Object.fromEntries(INFRA_TYPES.map(k=>[k,features.filter(f=>f.kind===k).length]));
 const standCapacities=features.filter(f=>f.kind==="parking_position"&&Object.hasOwn(CODE_LIMITS,f.xpMaxCode)).map(f=>({featureId:f.id,code:f.xpMaxCode,source:"X-Plane apt.dat ramp metadata"}));
 const xpCapacityReview=features.filter(f=>f.kind==="parking_position"&&code==="MMMX"&&["T1 Gate 26","T1 Gate 34A"].includes(f.ref)).map(f=>({featureId:f.id,sourceName:f.ref,sourceCode:f.xpMaxCode,reportedCode:"F",status:"pending-review"}));
 const graph=buildGroundGraph(features);
 const pack=applyXpCorrections({schema:INFRA_SCHEMA,airportId:airport.id,code,lat:airport.lat,lng:airport.lng,radius:queryRadius(airport),coverage:"xp-staging",fetchedAt:now,source:"x-plane-apt.dat",sourceFormat:source.format,eligibleForProduction:false,features:[...features,...runwayGroups],counts:{...counts,runway:counts.runway+runwayGroups.length},graph,standCapacities,xpCapacityReview,xpStandAccess,xpStandEvidence,xpHeavyAccess,xpCurvedHeavyAccess,xpHoldingCandidates:holdingCandidates,xpRunways:source.runways.map(r=>({...r,ends:r.ends.map(e=>({...e,position:point(e.coordinates)}))})),xpIssues:source.issues||[],blockers:["Unverified stand connections","Holding candidates not validated against markings; runway controller integration pending","Aircraft size and hotzone restrictions not enforced by legacy router","Persistent identity mapping not established"]});
 return code==="MMMX"?{...pack,xpGate26Sequence:auditXpGate26Sequence(pack,source,mmmxPreview,MMMX_HEAVY_STANDS)}:pack;
}
