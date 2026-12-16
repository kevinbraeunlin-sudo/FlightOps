import {AIRCRAFT} from "./aircraft.js";
import {aircraftContour,diagnosticContourModel,contourProbePoints} from "./aircraftContourDiagnostics.js";
import {projectAirportMetres} from "./aircraftFootprints.js";
import {aircraftCode} from "./standCodes.js";
export function xpContourSurface(preview,origin){
 const xy=c=>projectAirportMetres({lat:c[1],lng:c[0]},origin);
 const polygons=preview.pavement.map(f=>f.geometry.coordinates.map(r=>r.map(xy))).map(r=>({r,minX:Math.min(...r[0].map(p=>p.x)),maxX:Math.max(...r[0].map(p=>p.x)),minY:Math.min(...r[0].map(p=>p.y)),maxY:Math.max(...r[0].map(p=>p.y))})),runways=preview.runways.map(f=>f.geometry.coordinates[0].map(xy));
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;};
 return {xy,paved:p=>polygons.some(b=>p.x>=b.minX&&p.x<=b.maxX&&p.y>=b.minY&&p.y<=b.maxY&&inside(p,b.r[0])&&!b.r.slice(1).some(r=>inside(p,r))),runway:p=>runways.some(r=>inside(p,r))};
}
export function auditXpContourPath(model,samples,surface,towAttached=true){
 const m=diagnosticContourModel(model);if(!m)return {status:"missing-dimensions",operational:false};
 if(!samples?.length)throw Error("No contour samples");
 let aircraftOutside=0,tugOutside=0,coupledOutside=0,runwayOverlap=0,firstOutsideM=null;const parts=new Set();
 let count=0,tugId=null;
 for(let i=0;i<samples.length;i++){
  const a=samples[i],b=samples[Math.min(i+1,samples.length-1)],p=surface.xy(a.coordinates),q=surface.xy(b.coordinates),dh=(b.heading-a.heading+540)%360-180;
  if(![p.x,p.y,q.x,q.y,a.heading,b.heading].every(Number.isFinite))throw Error("Invalid contour path sample");
  const steps=i===samples.length-1?1:Math.max(1,Math.ceil(Math.hypot(q.x-p.x,q.y-p.y)/2),Math.ceil(Math.abs(dh)/2));
  for(let j=0;j<steps;j++){
   const t=j/steps,pose={x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t,heading:a.heading+dh*t},c=aircraftContour(m,pose,towAttached);
   tugId=c.tugId;let outside=false,towOutside=false,rw=false;
   for(const point of contourProbePoints(c,4)){
    if(!surface.paved(point)){parts.add(point.part);if(point.part==="tug")towOutside=true;else outside=true;}
    if(surface.runway(point))rw=true;
   }
   count++;if(outside)aircraftOutside++;if(towOutside)tugOutside++;if(outside||towOutside){coupledOutside++;if(firstOutsideM===null)firstOutsideM=Number.isFinite(a.s)&&Number.isFinite(b.s)?a.s+(b.s-a.s)*t:null;}if(rw)runwayOverlap++;
  }
 }
 return {status:"contour-sampled",modelId:m.id,dimensionStatus:m.dimensionStatus,tugId,samples:count,aircraftOutside,tugOutside,coupledOutside,runwayOverlap,firstOutsideM,parts:[...parts].sort(),approximate:true,operational:false};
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
