// Conservative provisional game arrival-window guard. No real ATC minima.
import {distance} from "./runwayPlanning.js";
import {physicalRunway} from "./runwayIdentity.js";
import {liveShapesConflict} from "./liveAircraftGround.js";
import {approachActive,finalCoordinates} from "./progressiveApproach.js";
import {wakeCategory,wakeSeconds} from "./progressiveTower.js";
export const ARRIVAL_WINDOW_BUFFER_S=30,ARRIVAL_WINDOW_BOUNDARY_NM=10;
// Conservative time-to-final-boundary proxy for the actual synthetic legs.
// A direct radial distance incorrectly treats an aircraft flying AWAY on
// downwind as already entering final. Deduct a generous allowance for
// fly-by turns; holds use the shortest direct rejoin rather than a full orbit.
export function arrivalBoundaryDistance(approach,pose){
 const rw=approach?.runway;
 if(!rw?.threshold)return null;
 const radial=Math.max(0,distance(pose,rw.threshold)-ARRIVAL_WINDOW_BOUNDARY_NM);
 const pts=approach.points;
 if(approach.stage==="Final"){
  // Older checkpoint fixtures can lack the runway heading. Preserve the
  // radial fallback rather than propagating NaN into the arrival window.
  if(!Number.isFinite(rw.heading))return radial;
  const c=finalCoordinates(rw,pose);
  return Number.isFinite(c.alongNm)?Math.max(0,c.alongNm-ARRIVAL_WINDOW_BOUNDARY_NM):radial;
 }
 if(!pts||!["Entry","Downwind","Base"].includes(approach.stage))return radial;
 const points=approach.stage==="Entry"?[pts.start,pts.base,pts.intercept]:approach.stage==="Downwind"?[pts.base,pts.intercept]:[pts.intercept];
 if(points.some(p=>!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lng)))return radial;
 const routed=points.reduce((sum,p,i)=>sum+distance(i?points[i-1]:pose,p),0)+Math.max(0,distance(pts.intercept,rw.threshold)-ARRIVAL_WINDOW_BOUNDARY_NM);
 // At most a 5NM lead per transition, and a radial lower bound.
 return Math.max(radial,routed-5*points.length);
}
export function arrivalWindow(state,airport,plan,departureId,now,clearAt,barriers=[]){
 let earliest=null,otherId=null,source=null,arrivalRunway=null;
 for(const t of state.tails){
  if(t.id===departureId||t.phase!=="Airborne")continue;
  const r=state.records[t.flightKey],g=r?.groundPreview;if(r?.destinationId!==airport.id)continue;
  const a=g?.approach,l=g?.landing;
  if(l&&!["Final","Go-around","Missed approach pending"].includes(l.stage))continue;
  // An unresolved airborne arrival is not proof of a free arrival window.
  if(a&&!approachActive(a)&&!l&&!["Unresolved","Unavailable","Complete"].includes(a.stage))continue;
  const intent=g?.arrivalIntent;
  const assigned=intent&&now-intent.checkedAt<=30000&&g.center?.stage!=="Complete"?intent.runway:null;
  const rw=l?.plan??a?.runway??assigned;
  if(rw&&physicalRunway(rw.ident)!==plan.key){
   const foreign=barriers.filter(b=>b.key===physicalRunway(rw.ident)).map(b=>b.shape);
   if(foreign.length&&plan.shapes?.length&&!liveShapesConflict(plan.shapes,foreign))continue;
  }
  const p=g?.pose;if(!p||![p.lat,p.lng,p.groundSpeedKt].every(Number.isFinite)){earliest=now;otherId=t.id;source="Missing airborne pose";arrivalRunway=rw?.ident??null;break;}
  const routed=!l&&a?arrivalBoundaryDistance(a,p):null;
  const nm=routed??Math.max(0,distance(p,rw?.threshold??airport)-ARRIVAL_WINDOW_BOUNDARY_NM);
  const eta=now+nm/Math.max(300,p.groundSpeedKt)*3600000;
  if(earliest===null||eta<earliest){earliest=eta;otherId=t.id;source=l?"Tower landing":a?"Approach "+a.stage:assigned?"Center assigned runway":"Unassigned inbound";arrivalRunway=rw?.ident??null;}
 }
 return {allowed:earliest===null||Number.isFinite(clearAt)&&clearAt+ARRIVAL_WINDOW_BUFFER_S*1000<earliest,earliest,otherId,clearAt,source,arrivalRunway};
}
export function arrivalWakeUntil(state,airportId,plan,modelId){
 let at=0;
 for(const r of Object.values(state.records)){
  const l=r.groundPreview?.landing;
  if(l?.plan.airportId!==airportId||l.plan.key!==plan.key||r.actual.ON==null)continue;
  at=Math.max(at,r.actual.ON+1000*wakeSeconds(wakeCategory(l.modelId),wakeCategory(modelId)));
 }
 return at;
}
