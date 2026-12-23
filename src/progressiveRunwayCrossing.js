// POE Tower III: only a complete mapped transverse crossing, no runway taxi.
// Game geometry, not an operational clearance system.
import {livePose,liveShape,liveSweep,liveShapesConflict,liveStoppingShapes,liveRunwayLimit} from "./liveAircraftGround.js";
import {physicalRunway} from "./runwayIdentity.js";
const EPS=1e-6,STEP=2,EXIT_BUFFER=6,MAX_CROSSING=450;
const touches=(shapes,barriers)=>barriers.filter(b=>liveShapesConflict(shapes,[b.shape]));
const signed=(p,b)=>(p.x-b.x)*b.v.x+(p.y-b.y)*b.v.y;
export function crossingPlan(path,motion,barriers,origin,selected){
 if(!path||path.reverse||motion?.kind!=="runway crossing required"||!motion.complete||Math.abs(motion.v)>EPS||!Number.isFinite(motion.s)||motion.s<0||motion.s>=path.length)return null;
 const from=motion.s,start=liveShape(livePose(path,from),path.modelId,origin);
 if(touches([start],barriers).length)return null;
 const first=touches(liveSweep(path,from,Math.min(path.length,from+STEP),origin),barriers);
 const keys=[...new Set(first.map(b=>b.key))],key=keys[0];
 if(keys.length!==1||!key||key===physicalRunway(selected))return null;
 const axis=first[0].shape,side=Math.sign(signed(start,axis));if(!side)return null;
 const own=barriers.filter(b=>b.key===key),foreign=barriers.filter(b=>b.key!==key);
 let entered=false,clearFrom=null;
 for(let a=from;a<path.length-EPS&&a-from<MAX_CROSSING;a+=STEP){
  const b=Math.min(path.length,a+STEP),shapes=liveSweep(path,a,b,origin);
  if(touches(shapes,foreign).length)return null;
  if(touches(shapes,own).length){entered=true;clearFrom=null;continue;}
  if(!entered)continue;
  if(clearFrom==null)clearFrom=a;
  if(b-clearFrom<EXIT_BUFFER-EPS)continue;
  const end=liveShape(livePose(path,b),path.modelId,origin);
  // Opposite side of original runway axis; reject turnbacks and longitudinal runway taxi.
  if(Math.sign(signed(end,axis))!==-side||Math.abs(signed(end,axis))<=axis.halfWidth)return null;
  const lengthAlong=Math.abs((end.x-start.x)*axis.u.x+(end.y-start.y)*axis.u.y);
  if(lengthAlong>2*Math.abs(signed(end,axis)-signed(start,axis)))return null;
  const corridor=liveSweep(path,from,b,origin);
  if(touches(corridor,foreign).length||touches([end],barriers).length)return null;
  const next=liveRunwayLimit(path,barriers,origin,selected,b);
  if(next.distance<b||next.kind==="already inside runway protection")return null;
  return {key,from,end:b,shapes:corridor,next};
 }
 return null;
}
// A physical runway may have several independent transverse crossing
// grants, but no takeoff, line-up, landing or other exclusive operation
// may share that runway. Only owners derived from verified ordinary
// crossing plans opt in; departure-intersection and landing-exit owners
// remain exclusive even if their display stage says "Runway crossing".
export function crossingGrantBlocker(plan,owners,vehicles,id,origin){
 if(!plan?.key||!Array.isArray(plan.shapes)||!plan.shapes.length)return {reason:"Runway crossing geometry not verified"};
 for(const o of owners){
  if(o.id===id)continue;
  const shapes=o.fullShapes||o.shapes;
  const shareable=o.shareableCrossing===true&&o.stage==="Runway crossing"&&!o.role&&Array.isArray(shapes)&&shapes.length>0;
  if(o.key===plan.key&&!shareable)return {id:o.id,reason:"Runway reserved · "+(o.stage||"protected operation")};
  if(Array.isArray(shapes)&&liveShapesConflict(shapes,plan.shapes))return {id:o.id,reason:"Crossing corridor occupied · aircraft "+o.id};
 }
 for(const v of vehicles)if(v.id!==id&&liveShapesConflict(plan.shapes,liveStoppingShapes(v,origin)))return {id:v.id,reason:"Conflicting ground traffic · aircraft "+v.id};
 return null;
}
export function crossingCanGrant(plan,owners,vehicles,id,origin){
 return crossingGrantBlocker(plan,owners,vehicles,id,origin)===null;
}
export function crossingOwners(state,airportId=null,records=Object.values(state.records)){
 return records.flatMap(r=>{const c=r.groundPreview?.crossing,airport=r.groundPreview?.taxiIn?r.destinationId:r.originId;if(!c||c.clearedAt!=null||airportId!=null&&airport!==airportId)return [];return [{id:r.aircraftId,airportId:airport,key:c.plan.key,ident:c.plan.key,stage:"Runway crossing",shareableCrossing:true,shapes:c.plan.shapes,fullShapes:c.plan.shapes,grantedAt:c.grantedAt}];});
}

 // Communication ownership is distinct from a physical runway reservation.
 // Provisional game policy: consecutive verified transverse crossings with
 // at most 350 m of intervening mapped taxi path form one Tower contact.
 // No frequency database or real airport jurisdiction is implied.
export const CROSSING_CONTACT_GAP_M=350;
export function nextCrossingContact(path,completed,next,barriers,origin,selected){
 if(next?.kind!=="runway crossing required"||!Number.isFinite(next.distance)||next.distance<completed.end||next.distance-completed.end>CROSSING_CONTACT_GAP_M)return null;
 const plan=crossingPlan(path,{s:next.distance,v:0,kind:next.kind,complete:true},barriers,origin,selected);
 return plan&&plan.key!==completed.key?{key:plan.key,holdAt:next.distance}:null;
}
export function contactCrossingTower(g,at){
 if(g.crossingContact?.controller==="Tower")return;
 g.crossingContact={controller:"Tower",since:at,next:null};
 (g.crossingHandoffs??=[]).push({from:"Ground",to:"Tower",at});
}
export function completeCrossingContact(g,at,next){
 if(g.crossingContact?.controller!=="Tower")contactCrossingTower(g,g.crossing?.grantedAt??at);
 if(next){g.crossingContact={...g.crossingContact,next};return;}
 g.crossingContact={controller:"Ground",since:at,next:null};
 (g.crossingHandoffs??=[]).push({from:"Tower",to:"Ground",at});
}
