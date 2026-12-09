// Conservative provisional game arrival-window guard. No real ATC minima.
import {distance} from "./runwayPlanning.js";
import {physicalRunway} from "./runwayIdentity.js";
import {liveShapesConflict} from "./liveAircraftGround.js";
import {approachActive} from "./progressiveApproach.js";
import {wakeCategory,wakeSeconds} from "./progressiveTower.js";
export const ARRIVAL_WINDOW_BUFFER_S=30,ARRIVAL_WINDOW_BOUNDARY_NM=10;
export function arrivalWindow(state,airport,plan,departureId,now,clearAt,barriers=[]){
 let earliest=null,otherId=null;
 for(const t of state.tails){
  if(t.id===departureId||t.phase!=="Airborne")continue;
  const r=state.records[t.flightKey],g=r?.groundPreview;if(r?.destinationId!==airport.id)continue;
  const a=g?.approach,l=g?.landing;
  if(l&&!["Final","Go-around","Missed approach pending"].includes(l.stage))continue;
  // An unresolved airborne arrival is not proof of a free arrival window.
  if(a&&!approachActive(a)&&!l&&!["Unresolved","Unavailable","Complete"].includes(a.stage))continue;
  const rw=l?.plan??a?.runway;
  if(rw&&physicalRunway(rw.ident)!==plan.key){
   const foreign=barriers.filter(b=>b.key===physicalRunway(rw.ident)).map(b=>b.shape);
   if(foreign.length&&plan.shapes?.length&&!liveShapesConflict(plan.shapes,foreign))continue;
  }
  const p=g?.pose;if(!p||![p.lat,p.lng,p.groundSpeedKt].every(Number.isFinite)){earliest=now;otherId=t.id;break;}
  const nm=distance(p,rw?.threshold??airport);
  const eta=now+Math.max(0,nm-ARRIVAL_WINDOW_BOUNDARY_NM)/Math.max(300,p.groundSpeedKt)*3600000;
  if(earliest===null||eta<earliest){earliest=eta;otherId=t.id;}
 }
 return {allowed:earliest===null||Number.isFinite(clearAt)&&clearAt+ARRIVAL_WINDOW_BUFFER_S*1000<earliest,earliest,otherId,clearAt};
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
