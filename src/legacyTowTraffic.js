// Spatial coexistence for the legacy fixed-trajectory dispatcher.
// A tow has uncertain completion time: reserve its full mapped path, not an
// invented ETA. Only geometrically independent, mapped flights may coexist.
import {groundFootprintWindows} from "./footprintReservations.js";
import {liveSweep,liveShape,createGroundShapeIndex} from "./liveAircraftGround.js";
import {getAircraft} from "./aircraft.js";
import {aircraftFootprint} from "./aircraftFootprints.js";
const cache=new WeakMap();
const finitePoint=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lng);
const project=(p,o)=>({x:(p.lng-o.lng)*111195*Math.cos(o.lat*Math.PI/180),y:(p.lat-o.lat)*111195});
function corridor(plan,origin){
 if(!plan?.paths?.length||!finitePoint(origin))return null;
 const key=origin.lat+":"+origin.lng,old=cache.get(plan);if(old?.key===key)return old.index;
 try{
  const shapes=[];
  for(const path of plan.paths)for(let start=0;start<path.length;start+=50){const end=Math.min(path.length,start+50);shapes.push(...liveSweep(path,start,end,origin,true).map(s=>({...s,halfLength:s.halfLength+8})),...liveSweep(path,start,end,origin,true,true));}
  if(!shapes.length)return null;
  // Retain the previous broad corridor AND the physical tug reach.
  const index=createGroundShapeIndex(shapes);cache.set(plan,{key,index});return index;
 }catch{return null;}
}
function flightShapes(g,runway,origin,arrival){
 if(!g||g.blocked||!runway||!finitePoint(runway.threshold)||!finitePoint(runway.opposite))return null;
 const rows=groundFootprintWindows(g,origin,arrival),m=getAircraft(g.modelId);
 if(!rows?.length||!m)return null;
 const shapes=rows.map(({shape:r})=>({...r,halfLength:r.halfLength+8}));
 // Protect the complete runway strip swept by the aircraft as well as taxi.
 const a=project(runway.threshold,origin),b=project(runway.opposite,origin),dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
 if(len<1)return null;
 const n=Math.ceil(len/100);
 for(let i=0;i<n;i++){const t=(i+.5)/n,r=aircraftFootprint({x:a.x+dx*t,y:a.y+dy*t,heading:Math.atan2(dx,dy)*180/Math.PI,lengthM:m.lengthM,wingspanM:m.wingspanM});r.halfLength+=len/(2*n)+8;r.halfWidth+=2;shapes.push(r);}
 if(arrival&&g.stand?.position)shapes.push(liveShape({...g.stand.position,heading:g.stand.heading},g.modelId,origin));
 return shapes;
}
// Null means clear. Unknown geometry is a conflict, never an implicit clearance.
export function towPlanFlightConflict(plan,g,runway,origin,arrival=false){
 const index=corridor(plan,origin);
 if(!index)return "unverified tow geometry";
 try{const shapes=flightShapes(g,runway,origin,arrival);return !shapes?"unverified flight ground route":index.conflicts(shapes)?"overlapping ground protection corridor":null;}
 catch{return "unverified flight ground route";}
}
export function legacyTowFlightConflict(jobs,airport,g,runway,arrival=false){
 for(const j of Object.values(jobs??{})){
  if(j.airportId!==airport.id)continue;
  const reason=towPlanFlightConflict(j.plan,g,runway,airport,arrival);
  if(reason)return {aircraftId:j.aircraftId,reason};
 }
 return null;
}
export function committedTowConflict(plan,flights,airport,at,aircraftId){
 for(const f of flights){
  if(f.aircraftId==null||f.aircraftId===aircraftId||f.arrival<=at)continue;
  // A mapped departure ceases to be a ground conflict after its taxi and
  // conservative takeoff allowance. Unknown departures remain protected.
  if(f.origin?.id===airport.id&&(!f.groundDeparture||at<f.departure+f.groundDeparture.durationMs+120000)){
   const reason=towPlanFlightConflict(plan,f.groundDeparture,f.runwayPlan?.departure,airport,false);
   if(reason)return reason;
  }
  if(f.destination?.id===airport.id){
   const reason=towPlanFlightConflict(plan,f.groundArrival,f.runwayPlan?.arrival,airport,true);
   if(reason)return reason;
  }
 }
 return null;
}
// A completed tow becomes a stationary aircraft. Prevent accepting a second
// transfer whose final parking pose would permanently obstruct the other
// transfer's reserved route. Use the same conservative corridor envelopes.
// Deliberately compare full routes: no assumed order or completion ETA.
export function towDestinationConflict(plan,jobs,airport,aircraftId){
 const others=Object.values(jobs??{}).filter(j=>j.airportId===airport.id&&j.aircraftId!==aircraftId);
 if(!others.length)return null;
 const prospective=corridor(plan,airport);
 if(!prospective||!finitePoint(plan.target?.position))return {aircraftId:others[0].aircraftId,reason:"unverified tow destination corridor"};
 for(const j of others){
  try{
   const existing=corridor(j.plan,airport);
   if(!existing||!finitePoint(j.plan.target?.position))return {aircraftId:j.aircraftId,reason:"unverified active tow corridor"};
   const parkedNew=liveShape({...plan.target.position,heading:plan.target.heading},plan.modelId,airport);
   const parkedOther=liveShape({...j.plan.target.position,heading:j.plan.target.heading},j.plan.modelId,airport);
   if(existing.conflicts([parkedNew]))return {aircraftId:j.aircraftId,reason:"new destination "+plan.target.label+" would obstruct active tow route"};
   if(prospective.conflicts([parkedOther]))return {aircraftId:j.aircraftId,reason:"active tow destination "+j.plan.target.label+" would obstruct new tow route"};
  }catch{return {aircraftId:j.aircraftId,reason:"unverified tow destination geometry"};}
 }
 return null;
}
export function legacyTowStandConflict(jobs,airport,stand,modelId,aircraftId){
 if(!finitePoint(stand?.position))return true;
 for(const j of Object.values(jobs??{})){
  if(j.airportId!==airport.id||j.aircraftId===aircraftId)continue;
  try{const index=corridor(j.plan,airport);if(!index||index.conflicts([liveShape({...stand.position,heading:stand.heading},modelId,airport)]))return true;}catch{return true;}
 }
 return false;
}
