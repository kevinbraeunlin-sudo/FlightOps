// Explicit staged manual pushback acceptance adapter. No new movement
// controller, no operational admission, no automatic fallback to another gate.
import {surfaceEdgeAllowed} from './airportSurfacePolicy.js';
import {xpSourceNodeIndex} from './xplaneMandatoryTaxi.js';
import {xpContourSurface,auditXpContourPath,xpDiagnosticStandCompatibility} from './xplaneFleetContourAudit.js';
import {checkXpNativePushback} from './xplaneNativePushbackCheck.js';
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from './liveAircraftGround.js';
import {distance} from './runwayPlanning.js';
import {getAircraft} from './aircraft.js';
const turn=(a,b)=>Math.abs((a-b+540)%360-180);
const heading=(a,b)=>(Math.atan2(b.x-a.x,b.y-a.y)*180/Math.PI+360)%360;
const coord=n=>[n.lon,n.lat];
const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function manualTaxiHandoffs(pack,surface,release,modelId){
 if(pack?.source!=='x-plane-apt.dat'||pack.eligibleForProduction!==false)throw Error('Staging pack required');
 if(!Array.isArray(release?.coordinates)||!release.coordinates.every(Number.isFinite)||!Number.isFinite(release.heading))throw Error('Invalid release pose');
 const p=surface.xy(release.coordinates),runwayNodes=new Set(pack.features.filter(f=>f.kind==='runway').flatMap(f=>f.nodeIds??[])),features=new Map(pack.features.map(f=>[f.id,f])),choices=[];
 for(const e of pack.graph.edges){
  const f=features.get(e.wayId);
  if(e.kind!=='taxiway'||f?.kind!=='taxiway'||f.area||f.xpZones?.length||runwayNodes.has(e.from)||runwayNodes.has(e.to))continue;
  const dir=String(e.oneway||'').toLowerCase();
  if(!['','no','0','false','yes','1','true','-1'].includes(dir))continue;
  for(const [from,to] of [[e.from,e.to],[e.to,e.from]]){
   if(from===e.from?dir==='-1':['yes','1','true'].includes(dir))continue;
   if(!surfaceEdgeAllowed(pack,{...e,from,to},modelId,'taxi'))continue;
   const an=pack.graph.nodes[from],bn=pack.graph.nodes[to];if(!an||!bn)continue;
   const a=surface.xy(coord(an)),b=surface.xy(coord(bn)),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
   if(len<5)continue;
   const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/(len*len),offset=near(p,{x:a.x+t*dx,y:a.y+t*dy});
   if(t<0||t>1||offset>.5||near(p,b)<5||turn(release.heading,heading(p,b))>2||turn(release.heading,heading(a,b))>2)continue;
   if(!surface.paved(p)||surface.runway(p))continue;
   const sourceNode=f.xpSourceNodes?.[f.nodeIds.indexOf(to)];
   if(!Number.isSafeInteger(sourceNode))continue;
   choices.push({wayId:e.wayId,from,to,sourceNode,offsetM:offset,samples:[{coordinates:[...release.coordinates],heading:release.heading,s:0},{coordinates:coord(bn),heading:heading(p,b),s:near(p,b)}]});
  }
 }
 return choices.sort((a,b)=>a.offsetM-b.offsetM||a.samples[1].s-b.samples[1].s||a.wayId.localeCompare(b.wayId)||a.to-b.to);
}
export function checkManualNativeHandoff({pack,source,preview,draft}){
 if(pack?.source!=='x-plane-apt.dat'||pack.eligibleForProduction!==false||pack.code!==draft?.icao||draft.operational!==false||preview.airportId!==pack.airportId)throw Error('Matched staged draft required');
 const origin={id:pack.airportId,icao:pack.code,lat:pack.lat,lng:pack.lng};
 const index=Number(draft.standId.split('/')[1]),stand=source.stands[index],model=getAircraft(draft.modelId);
 if(!stand||draft.standId!=='xp-stand/'+index||stand.kind!=='gate'||!model)throw Error('Exact mapped gate and aircraft required');
 const match=xpDiagnosticStandCompatibility(pack,source,model,index);
 if(!match.eligible)throw Error('Stand compatibility: '+match.reason);
 const surface=xpContourSurface(preview,origin),barriers=runwayBarriers(pack,origin),sourceIndex=xpSourceNodeIndex(pack);
 const raw=draft.samples.map(p=>({coordinates:surface.ll({x:p.x,y:-p.y}),heading:p.heading,s:p.s}));
 const contour=auditXpContourPath(model,raw,surface,true);
 const base={contour,nativeControllerVerified:false,forwardTaxiVerified:false,operational:false,productionReady:false};
 const fail=(reason,extra={})=>({...base,...extra,status:'blocked',reason});
 if(contour.coupledOutside||contour.runwayOverlap||contour.obstacleOverlap)return fail('Draft aircraft/tug contour exceeds mapped pavement or runway protection');
 const choices=manualTaxiHandoffs(pack,surface,raw.at(-1),model.id).filter(c=>sourceIndex.get(c.sourceNode)===c.to);
 if(!choices.length)return fail('Release pose must align with a permitted mapped forward taxiway edge (within 0.5 m and 2 degrees)');
 const failures=[];
 for(const join of choices)try{
  const feature=pack.features.find(f=>f.id===join.wayId);
  const trial={standIndex:index,name:stand.name,connection:'manual-native-release',towSourceCode:feature.xpMaxCode,aligned:{samples:raw},taxiOut:{samples:join.samples,networkEndNode:join.sourceNode,sourceEdges:[{code:feature.xpMaxCode,name:feature.ref,from:feature.xpSourceNodes[feature.nodeIds.indexOf(join.from)],to:join.sourceNode}]}};
  const native={liveGroundPath,livePose,liveRunwayLimit,distance};
  const evidence=checkXpNativePushback({stand,modelId:model.id,trial,origin,surface,barriers,native});
  const path=liveGroundPath(raw.map(p=>({lat:p.coordinates[1],lng:p.coordinates[0]})),model.id,22.5,true);
  // Recheck the actual native smoothed path, not just authoring curves.
  const actual=[];let min=Infinity,previous=null;
  for(let s=0;;s=Math.min(path.length,s+.5)){
   const p=livePose(path,s);
   if(previous){const dh=turn(previous.heading,p.heading)*Math.PI/180;if(dh>1e-6)min=Math.min(min,(s-previous.s)/dh);}
   const sample={coordinates:[p.lng,p.lat],heading:p.heading,s};actual.push(sample);previous=sample;
   if(s===path.length)break;
  }
  if(min<draft.profile.minRadiusM-1)throw Error('Native smoothed path below provisional minimum radius');
  let at=0;
  for(const pose of draft.poses){
   const desired={x:pose.x,y:-pose.y};let found=false;
   for(;at<actual.length;at++){const q=actual[at];if(near(surface.xy(q.coordinates),desired)<=.75&&turn(q.heading,pose.heading)<=5){found=true;break;}}
   if(!found)throw Error('Native path misses a requested position or heading');
  }
  const swept=auditXpContourPath(model,actual,surface,true);
  if(swept.coupledOutside||swept.runwayOverlap||swept.obstacleOverlap)throw Error('Native swept aircraft/tug contour blocked');
  return {...base,status:'local-native-pass',contour:swept,nativeControllerVerified:true,forwardTaxiVerified:true,minimumSampledRadiusM:Number.isFinite(min)?min:null,evidence,join:{wayId:join.wayId,sourceNode:join.sourceNode,nativeNode:join.to,offsetM:join.offsetM},trial,failures};
 }catch(e){failures.push({wayId:join.wayId,sourceNode:join.sourceNode,reason:String(e?.message??e)});}
 return fail(failures[0]?.reason??'Native handoff unresolved',{failures});
}
