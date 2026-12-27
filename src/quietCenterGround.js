// A checkpoint-local window for skipping only inactive Ground preparation.
// Center motion, its one-second steps and all controller calls stay unchanged.
export const QUIET_CENTER_WINDOW_MS=60000;
const parkedPhases=new Set(["Parked","Ground handling","Boarding","Final checks","Ready for departure"]);
export function quietCenterGroundWindow(state,target,step){
 const now=state.cursor;
 if(!Number.isSafeInteger(step)||step<=0||!Number.isSafeInteger(now)||now%step||!Number.isSafeInteger(target)||target<now+step||
    state.ghostQueue?.length||state.ghostArchive?.length||Object.keys(state.groundTows??{}).length)return null;
 let until=Math.min(target,now+Math.floor(QUIET_CENTER_WINDOW_MS/step)*step),centerKey=null;
 // Never process a lifecycle event in a reused preparation window. An event
 // at a fractional tick is handled by the normal outer loop on that tick.
 for(const event of state.queue){
  if(!Number.isSafeInteger(event.at))return null;
  until=Math.min(until,Math.ceil(event.at/step)*step-step);
 }
 for(const t of state.tails){
  const r=t.flightKey==null?null:state.records[t.flightKey],g=r?.groundPreview,c=g?.center;
  if(t.flightKey!=null&&!r||r?.ghost||t.arrivalServiceKey!=null)return null;
  if(t.phase==="Airborne"){
   if(centerKey!==null||t.airportId!==null||!r||!Number.isSafeInteger(r.actual?.OUT)||!Number.isSafeInteger(r.actual?.OFF)||r.actual.ON!=null||r.actual.IN!=null||
      g?.stage!=="Center cruise"||c?.stage!=="Cruise"||c.lastAt!==now||g.pose?.airborne!==true||g.tower?.stage!=="Handoff"||g.departure?.stage!=="Complete"||g.approach||g.landing)return null;
   centerKey=t.flightKey;
  }else{
   // Unknown, blocked or prepared ground state is deliberately not eligible.
   if(t.airportId==null||!parkedPhases.has(t.phase)||g||r?.actual?.OUT!=null)return null;
   if(t.phase==="Ready for departure"){
    if(!Number.isSafeInteger(r?.scheduled)||r.scheduled<=now)return null;
    until=Math.min(until,Math.ceil(r.scheduled/step)*step);
   }
  }
 }
 if(centerKey===null||until<now+step)return null;
 return {key:centerKey,until};
}
export function canReuseQuietCenterGround(state,target,step,window){
 if(!window||state.cursor+step>window.until)return false;
 const current=quietCenterGroundWindow(state,target,step);
 return current!==null&&current.key===window.key;
}
