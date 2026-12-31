import {buildXpObstacleProbe} from "./xplaneObstacleDiagnostics.js";
import {recoverXpStandAccessCandidates} from "./xplaneStandAccessTrial.js";
import {inferXpPushbacks} from "./xplanePushbackTrial.js";
import {attachXpTaxiOut} from "./xplaneTaxiOutTrial.js";
import {CODE_LIMITS,standCodeAccepts} from "./standCodes.js";
import {AIRCRAFT} from "./aircraft.js";
import {aircraftContour,diagnosticContourModel,contourProbePoints,diagnosticGroundContacts} from "./aircraftContourDiagnostics.js";
import {projectAirportMetres} from "./aircraftFootprints.js";
import {aircraftCode} from "./standCodes.js";
export function xpContourSurface(preview,origin,obstacles=[]){
 const xy=c=>projectAirportMetres({lat:c[1],lng:c[0]},origin);
 const polygons=preview.pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p.x)),maxX:Math.max(...r[0].map(p=>p.x)),minY:Math.min(...r[0].map(p=>p.y)),maxY:Math.max(...r[0].map(p=>p.y))})),runways=preview.runways.map(f=>f.geometry.coordinates[0].map(xy));
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;};
 const ll=p=>[origin.lng+p.x/(111195*Math.cos(origin.lat*Math.PI/180)),origin.lat+p.y/111195];
 return {xy,ll,obstacles:buildXpObstacleProbe(obstacles,xy),paved:p=>polygons.some(b=>p.x>=b.minX&&p.x<=b.maxX&&p.y>=b.minY&&p.y<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r))),runway:p=>runways.some(r=>inside(p,r))};
}
export function auditXpContourPath(model,samples,surface,towAttached=true,options={}){
 const m=diagnosticContourModel(model);if(!m)return {status:"missing-dimensions",operational:false};
 if(!samples?.length)throw Error("No contour samples");
 let aircraftOutside=0,tugOutside=0,coupledOutside=0,runwayOverlap=0,firstOutsideM=null;const parts=new Set();
 let count=0,tugId=null,centerlineOutside=0,overhangOnly=0,gearOutside=0,tugContactOutside=0,obstacleOverlap=0,overhangWithContactsOnPavement=0;
 // Owner: external planform and existing live protection are the baseline. Estimated wheel groups are opt-in historical diagnostics only.
 const obstacleIds=new Set(),contactModel=options.includeEstimatedContacts===true?diagnosticGroundContacts(m,towAttached):null;
 const base=aircraftContour(m,{x:0,y:0,heading:0},towAttached),probes=contourProbePoints(base,4);tugId=base.tugId;
 for(let i=0;i<samples.length;i++){
  const a=samples[i],b=samples[Math.min(i+1,samples.length-1)],p=surface.xy(a.coordinates),q=surface.xy(b.coordinates),dh=(b.heading-a.heading+540)%360-180;
  if(![p.x,p.y,q.x,q.y,a.heading,b.heading].every(Number.isFinite))throw Error("Invalid contour path sample");
  const steps=i===samples.length-1?1:Math.max(1,Math.ceil(Math.hypot(q.x-p.x,q.y-p.y)/2),Math.ceil(Math.abs(dh)/2));
  for(let j=0;j<steps;j++){
   const t=j/steps,pose={x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t,heading:a.heading+dh*t};
   const h=pose.heading*Math.PI/180,cos=Math.cos(h),sin=Math.sin(h),centerOff=!surface.paved(pose);if(centerOff)centerlineOutside++;
   const world=point=>({x:pose.x+point.x*cos+point.y*sin,y:pose.y-point.x*sin+point.y*cos});
   let gearOff=false,tugContactOff=false;
   for(const contact of contactModel?.contacts||[])if(!surface.paved(world(contact))){if(contact.name==="tug-contact")tugContactOff=true;else gearOff=true;}
   if(gearOff)gearOutside++;if(tugContactOff)tugContactOutside++;
   let obstacleHit=false;
   if(surface.obstacles?.count)for(const shape of base.shapes)for(const id of surface.obstacles.hits(shape.points.map(world))){obstacleHit=true;obstacleIds.add(id);}
   if(obstacleHit)obstacleOverlap++;
   let outside=false,towOutside=false,rw=false,lateralOnly=true;
   for(const probe of probes){
    const point={x:pose.x+probe.x*cos+probe.y*sin,y:pose.y-probe.x*sin+probe.y*cos};
    if(!surface.paved(point)){parts.add(probe.part);if(probe.part==="tug")towOutside=true;else outside=true;if(!/wing|engine|propeller/.test(probe.part))lateralOnly=false;}
    if(surface.runway(point))rw=true;
   }
   if(outside&&lateralOnly&&!centerOff&&!towOutside){overhangOnly++;if(contactModel&&!gearOff&&!tugContactOff)overhangWithContactsOnPavement++;}
   count++;if(outside)aircraftOutside++;if(towOutside)tugOutside++;if(outside||towOutside){coupledOutside++;if(firstOutsideM===null)firstOutsideM=Number.isFinite(a.s)&&Number.isFinite(b.s)?a.s+(b.s-a.s)*t:null;}if(rw)runwayOverlap++;
  }
 }
 return {status:"contour-sampled",modelId:m.id,dimensionStatus:m.dimensionStatus,tugId,samples:count,aircraftOutside,tugOutside,coupledOutside,runwayOverlap,firstOutsideM,centerlineOutside,overhangOnly,gearClearance:contactModel?"unverified":"not-required-for-game-contour",gearContactStatus:contactModel?.status??"not-requested",gearOutside:contactModel?gearOutside:null,tugContactOutside:contactModel?tugContactOutside:null,overhangWithContactsOnPavement:contactModel?overhangWithContactsOnPavement:null,obstacleClearance:"unverified",obstacleDataStatus:surface.obstacles?.status??"no-obstacle-data",obstacleOverlap,obstacleIds:[...obstacleIds].sort(),parts:[...parts].sort(),approximate:true,operational:false};
}
// Pavement is not an obstacle polygon. Lateral wing/engine/propeller
// overhang alone is informational; retain full shape for collision/runway
// protection. Do not equate missing obstacle data with verified clearance.
// Estimated wheel contact groups remain optional diagnostic evidence.
export function xpContourMovementBlocker(c){
 if(c?.status!=="contour-sampled"||!["coupledOutside","overhangOnly","centerlineOutside","tugOutside","runwayOverlap","obstacleOverlap"].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)||c.overhangOnly>c.coupledOutside)return "contour-evidence-missing";
 if(c.obstacleOverlap>0)return "mapped-obstacle-overlap";
 if(c.runwayOverlap>0)return "runway-overlap";
 if(c.centerlineOutside>0)return "centerline-off-pavement";
 if(c.tugOutside>0)return "tug-envelope-overhang";
 if(c.coupledOutside>c.overhangOnly)return "other-envelope-overhang";
 return null;
}
// Every catalog type is included; the shared A320-derived path is a geometry
// stress test, NOT permission for other models to use that gate or taxiway.
export function auditXpFleetContours(pack,preview,models=AIRCRAFT){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const surface=xpContourSurface(preview,{lat:pack.lat,lng:pack.lng}),sample=preview.pushbackTrials.find(c=>c.name==="T1 Gate 5"&&c.aligned&&c.taxiOut)||preview.pushbackTrials.find(c=>c.aligned&&c.taxiOut);
 const rows=models.map(model=>{
  const m=diagnosticContourModel(model);
  if(!m)return {modelId:model.id,status:"missing-dimensions",operational:false};
  if(!sample)return {modelId:model.id,status:"no-reference-path",operational:false};
  return {modelId:model.id,code:aircraftCode(m.wingspanM),referenceStand:sample.name,scope:"shared-path-geometry-only",pushback:auditXpContourPath(m,sample.aligned.samples,surface,true),taxiOut:auditXpContourPath(m,sample.taxiOut.samples,surface,false),operational:false};
 });
 return {airport:pack.code,total:rows.length,sampled:rows.filter(r=>r.pushback?.status==="contour-sampled"&&r.taxiOut?.status==="contour-sampled").length,missing:rows.filter(r=>r.status==="missing-dimensions").length,rows,operational:false};
}

// Full catalog/stand matrix. Geometry evidence only; never writes stand links.
export function xpDiagnosticStandCompatibility(pack,source,model,standIndex){
 const m=diagnosticContourModel(model),stand=source.stands[standIndex],standId="xp-stand/"+standIndex;
 const feature=pack.features.find(f=>f.id===standId&&f.kind==="parking_position");
 if(!stand||!feature||feature.ref!==stand.name)return {eligible:false,reason:"source-identity-mismatch"};
 if(!m)return {eligible:false,reason:"missing-dimensions"};
 const code=aircraftCode(m.wingspanM),chart=pack.xpHeavyChart;
 if(!code)return {eligible:false,reason:"unsupported-aircraft-size"};
 if(chart?.models.includes(m.id)){
  return chart.stands.some(s=>s.standId===standId&&s.status==="matched"&&s.modelIds.includes(m.id))?{eligible:true,code,scope:"chart-model-match"}:{eligible:false,code,reason:"chart-stand-not-listed"};
 }
 const capacity=pack.standCapacities.find(c=>c.featureId===standId)?.code;
 const limit=chart?.stands.some(s=>s.standId===standId&&s.status==="matched")?stand.maxCode:capacity;
 if(!Object.hasOwn(CODE_LIMITS,limit))return {eligible:false,code,reason:"unknown-stand-size"};
 if(!standCodeAccepts(limit,code))return {eligible:false,code,reason:"stand-size"};
 const id=m.id,types=stand.aircraftTypes||[];
 const turboprop=m.turboprop===true||id.startsWith("dash-8")||id.startsWith("c-130")||["cessna-208","tbm-930"].includes(id);
 const piston=["cessna-172","xcub","pa-28"].includes(id),fighter=["fa-18e","a-10"].includes(id);
 const allowed=turboprop?types.includes("turboprops"):piston?types.includes("props"):fighter?types.includes("fighters"):types.includes("jets")||["D","E","F"].includes(code)&&types.includes("heavy");
 return allowed?{eligible:true,code,scope:"source-size-and-type"}:{eligible:false,code,reason:"source-aircraft-type"};
}
export function auditXpCompatibleStandContours(pack,source,preview,models=AIRCRAFT){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const surface=xpContourSurface(preview,{lat:pack.lat,lng:pack.lng}),groups=new Map(),rows=[];
 const count=(arr,key)=>arr.reduce((o,x)=>(o[x[key]]=(o[x[key]]||0)+1,o),{});
 // Each candidate is computed only once per size class, then the actual model
 // dimensions and tug are evaluated separately. No inferred arrival by reversal.
 const group=code=>{
  if(!groups.has(code)){
   const options={minimumCode:code,diagnostic:true},trials=attachXpTaxiOut(inferXpPushbacks(source,preview.pavement,preview.runways,options),source,preview.pavement,preview.runways,options);
   groups.set(code,new Map(trials.map(t=>[t.standIndex,t])));
  }
  return groups.get(code);
 };
 for(const model of models)for(const [standIndex,stand] of source.stands.entries()){
  const base={modelId:model.id,standId:"xp-stand/"+standIndex,standName:stand.name,standKind:stand.kind,operational:false,arrivalStatus:"unverified"};
  const match=xpDiagnosticStandCompatibility(pack,source,model,standIndex);
  if(!match.eligible){rows.push({...base,code:match.code??null,status:"excluded",reason:match.reason});continue;}
  const {code,scope}=match,eligible={...base,code,scope};
  if(scope==="chart-model-match"){
   const heavy=(pack.xpHeavyAccess||[]).find(x=>x.standIndex===standIndex),curved=(pack.xpCurvedHeavyAccess||[]).find(x=>x.standIndex===standIndex);
   const options=[];
   if(heavy?.label==="26"){
    const q=pack.xpGate26Sequence;
    if(q?.modelId===model.id&&q.contour)options.push({source:"scoped-gate26-pushback",contour:q.contour,blockers:["self-taxi-restricted","chart-crosswalk-pending"]});
   }else{
    for(const c of curved?.candidates||[])if(c.sourceCode==="F")options.push({source:"heavy-curved-candidate",contour:auditXpContourPath(model,c.samples,surface,true),blockers:["chart-crosswalk-pending","tow-release-unverified"]});
    if(!options.length)for(const c of heavy?.candidates||[])if(!c.blockers.length)for(const t of c.turns)options.push({source:"heavy-ray-candidate",contour:auditXpContourPath(model,t.samples,surface,true),blockers:["chart-crosswalk-pending","tow-release-unverified"]});
   }
   rows.push({...eligible,status:options.length?"heavy-pushback-sampled":"blocked",reason:options.length?"mandatory-taxi-out-pending":"heavy-access-unresolved",options});continue;
  }
  if(stand.kind!=="gate"){rows.push({...eligible,status:"blocked",reason:"non-gate-access-procedure-unverified"});continue;}
  const t=group(code).get(standIndex);
  if(!t?.aligned){rows.push({...eligible,status:"blocked",reason:t?"pushback-turn-unresolved":"no-pushback-candidate"});continue;}
  const pushback=auditXpContourPath(model,t.aligned.samples,surface,true);
  const out=t.taxiOut;
  if(!out){rows.push({...eligible,status:"pushback-sampled",reason:"taxi-out-unresolved",pushback});continue;}
  if(out.sourceEdges.some(e=>!e.code||e.code<code)||t.towSourceCode<code)throw Error("Diagnostic path exceeds source size");
  const taxiOut=auditXpContourPath(model,out.samples,surface,false);
  const flagged=[pushback,taxiOut].some(x=>xpContourMovementBlocker(x)!==null);
  rows.push({...eligible,status:flagged?"departure-geometry-flagged":"departure-sampled",reason:flagged?"sampled-contour-flag":"arrival-and-controller-unverified",pushback,taxiOut,networkEndSourceNode:out.networkEndNode});
 }
 const eligible=rows.filter(r=>r.status!=="excluded");
 return {airport:pack.code,total:rows.length,models:models.length,stands:source.stands.length,eligible:eligible.length,byStatus:count(rows,"status"),excludedByReason:count(rows.filter(r=>r.status==="excluded"),"reason"),blockedByReason:count(eligible.filter(r=>r.status==="blocked"),"reason"),rows,productionReady:false};
}

export function auditXpIndependentStandAccess(pack,source,preview,models=AIRCRAFT){
 if(pack?.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("Staging pack required");
 const surface=xpContourSurface(preview,{lat:pack.lat,lng:pack.lng}),groups=new Map(),rows=[],eligible=[];
 for(const model of models)for(let i=0;i<source.stands.length;i++){
  const match=xpDiagnosticStandCompatibility(pack,source,model,i);if(match.eligible)eligible.push({model,i,match});
 }
 for(const code of new Set(eligible.map(x=>x.match.code))){
  const indices=[...new Set(eligible.filter(x=>x.match.code===code).map(x=>x.i))],remote=indices.filter(i=>source.stands[i].kind==="tie_down");
  groups.set(code,{arrival:new Map(recoverXpStandAccessCandidates(source,surface,code,"arrival",indices).map(x=>[x.standIndex,x])),departure:new Map(recoverXpStandAccessCandidates(source,surface,code,"departure",remote).map(x=>[x.standIndex,x]))});
 }
 for(const {model,i,match} of eligible){
  const stand=source.stands[i],g=groups.get(match.code),chart=match.scope==="chart-model-match";
  function inspect(candidate){
   if(!candidate)return {status:"no-access-candidate"};
   const contour=auditXpContourPath(model,candidate.samples,surface,false);
   return {status:xpContourMovementBlocker(contour)!==null?"geometry-flagged":"geometry-sampled",networkSourceNode:candidate.networkSourceNode,edgeIndex:candidate.edgeIndex,directedSourceNodes:candidate.directedSourceNodes,sourceCode:candidate.sourceCode,lengthM:candidate.lengthM,minimumRadiusM:candidate.minimumRadiusM,searchStage:candidate.searchStage,contour,operational:false};
  }
  const arrival=inspect(g.arrival.get(i)),departure=stand.kind==="tie_down"&&!chart?inspect(g.departure.get(i)):{status:chart?"mandatory-procedure-pending":"pushback-procedure-required"};
  rows.push({modelId:model.id,standId:"xp-stand/"+i,standName:stand.name,standKind:stand.kind,code:match.code,scope:match.scope,arrival,departure,blockers:["external-contour-and-obstacle-clearance","controller-and-network-connection",...(chart?["mandatory-chart-route"]:[])],operational:false});
 }
 const counts=direction=>rows.reduce((o,r)=>(o[r[direction].status]=(o[r[direction].status]||0)+1,o),{});
 return {airport:pack.code,eligible:rows.length,arrival:counts("arrival"),departure:counts("departure"),rows,productionReady:false};
}

// Prioritized diagnostic categories are not operational clearance. Missing coverage remains separate.
export function summarizeXpAccessFindings(report){
 const directions=["arrival","departure"],result={eligible:report.eligible,productionReady:false};
 for(const direction of directions){
  const counts={},coverage={contourApproximate:0,obstacleDataMissing:0,obstacleClearanceUnverified:0},issues=[];
  for(const row of report.rows){
   const entry=row[direction],c=entry?.contour;let reason=entry?.status||"unreported";
   if(c){
    if(c.approximate!==false)coverage.contourApproximate++;
    if(c.obstacleDataStatus==="no-obstacle-data")coverage.obstacleDataMissing++;
    if(c.obstacleClearance!=="verified")coverage.obstacleClearanceUnverified++;
    if(c.obstacleOverlap>0)reason="mapped-obstacle-overlap";
    else if(c.runwayOverlap>0)reason="runway-overlap";
    else if(c.centerlineOutside>0)reason="centerline-off-pavement";
    else if(c.tugOutside>0)reason="tug-envelope-overhang";
    else if(c.coupledOutside>0)reason=c.overhangOnly===c.coupledOutside?"lateral-overhang-only":"other-envelope-overhang";
    else reason="sampled-no-geometry-flag";
   }
   counts[reason]=(counts[reason]||0)+1;
   if(reason!=="sampled-no-geometry-flag")issues.push({modelId:row.modelId,standId:row.standId,reason});
  }
  result[direction]={counts,coverage,issues};
 }
 return result;
}
