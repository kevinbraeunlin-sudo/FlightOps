import {auditXpContourPath,xpContourSurface} from "./xplaneFleetContourAudit.js";
import {auditXpCurvedHeavyPushbacks} from "./xplanePushbackTrial.js";
import {surfaceEdgeAllowed} from "./airportSurfacePolicy.js";
import {getAircraft} from "./aircraft.js";
import {gameTugForAircraft} from "./groundVehicles.js";
import {projectAirportMetres,footprintCorners} from "./aircraftFootprints.js";
import {liveShape} from "./liveAircraftGround.js";
export function auditXpGate26Sequence(pack,source,preview,chartStands){
 if(pack.code!=="MMMX"||pack.source!=="x-plane-apt.dat"||pack.eligibleForProduction!==false)throw Error("MMMX staging required");
 const modelId="747-8",standId="xp-stand/25",model=getAircraft(modelId),tug=gameTugForAircraft(model);
 const row=auditXpCurvedHeavyPushbacks(source,preview.pavement,preview.runways,chartStands.filter(s=>s.label==="26"),15)[0],c=row?.candidates.find(c=>c.edgeIndex===92);
 if(!c||!tug)return {status:"unresolved",operational:false};
 const f=pack.features.find(f=>f.id==="xp-edge/92"),edge={wayId:f.id,from:f.nodeIds[0],to:f.nodeIds[1]},context={standId,direction:"departure",purpose:"pushback"};
 const towAllowed=surfaceEdgeAllowed(pack,edge,modelId,"tow",context);
 const origin={lat:pack.lat,lng:pack.lng},xy=c=>projectAirportMetres({lat:c[1],lng:c[0]},origin);
 const polygons=preview.pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p.x)),maxX:Math.max(...r[0].map(p=>p.x)),minY:Math.min(...r[0].map(p=>p.y)),maxY:Math.max(...r[0].map(p=>p.y))})),runways=preview.runways.map(f=>f.geometry.coordinates[0].map(xy));
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;};
 const paved=p=>polygons.some(b=>p.x>=b.minX&&p.x<=b.maxX&&p.y>=b.minY&&p.y<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r)));
 const inspect=(shape)=>{
  const corners=footprintCorners(shape),points=[{x:shape.x,y:shape.y},...corners];for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];for(let j=1;j<8;j++)points.push({x:a.x+(b.x-a.x)*j/8,y:a.y+(b.y-a.y)*j/8});}
  return {outside:points.some(p=>!paved(p)),runway:points.some(p=>runways.some(r=>inside(p,r)))};
 };
 let aircraftOutside=0,coupledOutside=0,runwayOverlap=0,firstOutside=null;
 for(const sample of c.samples){
  const pose={lat:sample.coordinates[1],lng:sample.coordinates[0],heading:sample.heading},aircraft=inspect(liveShape(pose,modelId,origin,false)),coupled=inspect(liveShape(pose,modelId,origin,true));
  if(aircraft.outside)aircraftOutside++;if(coupled.outside){coupledOutside++;if(firstOutside===null)firstOutside=sample.s;}if(coupled.runway)runwayOverlap++;
 }
 const last=c.samples.at(-1),bySource=new Map(source.nodes.map(n=>[n.id,n.coordinates])),from=xy(last.coordinates),to=xy(bySource.get(67)),forwardHeading=(Math.atan2(to.x-from.x,to.y-from.y)*180/Math.PI+360)%360,headingDelta=Math.abs((last.heading-forwardHeading+540)%360-180);
 // B7 is a candidate continuation, not a released runway crossing. Record both runway intersections separately.
 const route=[67,84,204,136,135,215,137,169],crossings=[],links=[];
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],matches=pack.features.filter(f=>f.kind==="taxiway"&&f.ref==="B7"&&(f.xpSourceNodes?.[0]===a&&f.xpSourceNodes[1]===b||f.oneway==="no"&&f.xpSourceNodes?.[0]===b&&f.xpSourceNodes[1]===a));
  if(matches.length!==1)throw Error("B7 mapped path changed");
  const f=matches[0],forward=f.xpSourceNodes[0]===a,e={wayId:f.id,from:f.nodeIds[forward?0:1],to:f.nodeIds[forward?1:0]};
  links.push({from:a,to:b,allowed:surfaceEdgeAllowed(pack,e,modelId)});
 }
 for(const id of route){const refs=[...new Set(source.edges.filter(e=>e.kind==="runway"&&(e.from===id||e.to===id)).map(e=>e.name))];for(const runway of refs)crossings.push({sourceNode:id,runway,clearance:"required-not-granted"});}
 const forwardAllowed=surfaceEdgeAllowed(pack,{...edge,from:edge.to,to:edge.from},modelId);
 const contour=auditXpContourPath(model,c.samples,xpContourSurface(preview,origin),true);
 return {status:"diagnostic",modelId,standId,tugId:tug.id,sourceCode:f.xpMaxCode,effectiveTowCode:towAllowed?"F":f.xpMaxCode,towAllowed,straightLeadM:c.straightLeadM,pushbackLengthM:c.lengthM,minimumRadiusM:c.minimumRadiusM,finalHeading:last.heading,forwardHeading,headingDelta,forwardToB7M:Math.hypot(to.x-from.x,to.y-from.y),forwardAllowed,route,links,crossings,contour,envelope:{samples:c.samples.length,aircraftOutside,coupledOutside,runwayOverlap,firstOutside,method:"sampled native rectangular protection shape; not surveyed clearance"},phases:["couple","straight-reverse","curved-reverse","stop","release-pending","forward-to-B7-pending","runway-crossings-pending"],operational:false};
}
