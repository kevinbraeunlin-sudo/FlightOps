// Bounded isolated simulation search for exact, size-compatible release poses.
// Reuse the manual pose planner and native acceptance; no size waiver, graph
// edits, synthetic connectors, runway crossing or production activation.
import {manualPushbackProfile,reversePose} from './manualPushback.js';
import {surfaceEdgeAllowed} from './airportSurfacePolicy.js';
import {xpContourSurface,auditXpContourPath,xpDiagnosticStandCompatibility,xpContourMovementBlocker} from './xplaneFleetContourAudit.js';
import {buildXpManualPushbackDraft} from './xpManualPushback.js';
import {checkManualNativeHandoff} from './xpManualNativeHandoff.js';
import {getAircraft} from './aircraft.js';
const RAD=Math.PI/180;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function heavyReleasePoses(pack,surface,stand,modelId){
 if(pack?.source!=='x-plane-apt.dat'||pack.eligibleForProduction!==false)throw Error('Staging pack required');
 const p={x:stand.point[0],y:-stand.point[1]},profile=manualPushbackProfile(modelId),runwayNodes=new Set(pack.features.filter(f=>f.kind==='runway').flatMap(f=>f.nodeIds??[])),byId=new Map(pack.features.map(f=>[f.id,f])),choices=[];
 for(const e of pack.graph.edges){
  const f=byId.get(e.wayId);
  if(e.kind!=='taxiway'||f?.kind!=='taxiway'||f.area||f.xpZones?.length||runwayNodes.has(e.from)||runwayNodes.has(e.to))continue;
  const dir=String(e.oneway||'').toLowerCase();
  if(!['','no','0','false','yes','1','true','-1'].includes(dir))continue;
  for(const [from,to] of [[e.from,e.to],[e.to,e.from]]){
   if(from===e.from?dir==='-1':['yes','1','true'].includes(dir))continue;
   if(!surfaceEdgeAllowed(pack,{...e,from,to},modelId,'taxi'))continue;
   const a0=pack.graph.nodes[from],b0=pack.graph.nodes[to];if(!a0||!b0)continue;
   const a=surface.xy([a0.lon,a0.lat]),b=surface.xy([b0.lon,b0.lat]),len=distance(a,b);
   if(len<10)continue;
   const heading=(Math.atan2(b.x-a.x,b.y-a.y)/RAD+360)%360;
   for(const fraction of [.1,.25,.4,.55,.7,.85]){
    if((1-fraction)*len<5)continue;
    const q={x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction},gap=distance(p,q);
    if(gap<Math.max(20,profile.minRadiusM*.5)||gap>300||!surface.paved(q)||surface.runway(q))continue;
    choices.push({wayId:e.wayId,name:f.ref,code:f.xpMaxCode,from,to,sourceNode:f.xpSourceNodes?.[f.nodeIds.indexOf(to)],fraction,gapM:gap,pose:{x:q.x,y:-q.y,heading}});
   }
  }
 }
 return choices.sort((a,b)=>a.gapM-b.gapM||a.wayId.localeCompare(b.wayId)||a.to-b.to||a.fraction-b.fraction);
}
export function searchHeavyRelease({pack,source,preview,map,standId,modelId,limit=96}){
 if(pack?.code!==map?.icao||preview.airportId!==pack.airportId||map.operational!==false||!Number.isSafeInteger(limit)||limit<1||limit>192)throw Error('Matched staged search required');
 const stand=map.stands.find(s=>s.id===standId),index=Number(standId.split('/')[1]),model=getAircraft(modelId);
 if(!stand||!model||source.stands[index]?.name!==stand.name||!xpDiagnosticStandCompatibility(pack,source,model,index).eligible)throw Error('Incompatible exact stand/model');
 const surface=xpContourSurface(preview,{lat:pack.lat,lng:pack.lng}),targets=heavyReleasePoses(pack,surface,stand,modelId),start={x:stand.point[0],y:stand.point[1],heading:stand.heading};
 const failures={},examples=[],testedEdges=new Set(),results=[];let tested=0;
 function reject(reason,t,lead,detail){failures[reason]=(failures[reason]??0)+1;if(examples.length<24)examples.push({wayId:t.wayId,name:t.name,sourceNode:t.sourceNode,leadM:lead,reason,detail});}
 // Spread the limited search across different release edges before trying
 // additional straight leads. Every curve uses the unchanged model radius.
 for(const lead of [0,15,30,10,20]){
  for(const t of targets){
   if(tested>=limit)break;tested++;testedEdges.add(t.wayId);
   let draft;try{draft=buildXpManualPushbackDraft(map,standId,modelId,[...(lead?[reversePose(start,lead)]:[]),t.pose]);}catch(e){reject('reverse-geometry',t,lead,String(e?.message??e));continue;}
   const raw=draft.samples.map(p=>({coordinates:surface.ll({x:p.x,y:-p.y}),heading:p.heading,s:p.s}));
   const contour=auditXpContourPath(model,raw,surface,true);
   const blocker=xpContourMovementBlocker(contour);
   if(blocker){reject('swept-contour',t,lead,{blocker,outside:contour.coupledOutside,runway:contour.runwayOverlap,parts:contour.parts,overhangOnly:contour.overhangOnly});continue;}
   const native=checkManualNativeHandoff({pack,source,preview,draft});
   if(native.status!=='local-native-pass'){reject('native-handoff',t,lead,native.reason);continue;}
   results.push({target:t,leadM:lead,draft,native});
   // One confirmed local candidate is enough for the subsequent full-path
   // exercise. This search never claims complete airport acceptance.
   break;
  }
  if(results.length||tested>=limit)break;
 }
 return {status:results.length?'local-native-pass':'blocked',standId,modelId,sourceSha:map.sourceSha,correctionKey:map.correctionKey,availableReleasePoses:targets.length,nearbyEdges:[...new Set(targets.map(t=>t.wayId))],tested,testedEdges:[...testedEdges],failures,examples,searchExhausted:!results.length&&tested===targets.length*5,candidate:results[0]??null,operational:false,productionReady:false};
}
