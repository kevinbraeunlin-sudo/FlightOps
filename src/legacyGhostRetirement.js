// Legacy staged traffic retirement only; never creates or injects aircraft.
// Retained to preserve historical regression/compatibility behaviour.
import {distance} from "./runwayPlanning.js";
export const GHOST_BOUNDARY_NM=10;
export function retireGhostDepartures(s){
 for(const t of [...s.tails]){
  const r=s.records[t.flightKey],g=r?.groundPreview,z=g?.tower;
  if(r?.ghost?.direction!=="departure"||t.phase!=="Airborne"||z?.stage!=="Handoff"||!g.pose?.airborne||!z.plan.runwayEndPoint||distance(z.plan.runwayEndPoint,g.pose)<GHOST_BOUNDARY_NM)continue;
  s.ghostArchive??=[];s.ghostArchive.push({...r,retiredAt:s.cursor,retirement:"10 NM departure boundary",lastPose:{...g.pose}});
  s.ghostLog??=[];s.ghostLog.push({type:"despawn",id:t.id,at:s.cursor,direction:"departure",boundaryNm:GHOST_BOUNDARY_NM});
  s.tails=s.tails.filter(x=>x.id!==t.id);delete s.records[t.flightKey];delete s.initialStands[t.id];if(s.parkedStands)delete s.parkedStands[t.id];
 }
 return s;
}
