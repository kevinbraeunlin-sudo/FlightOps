// Simulation off-block tolerance, not a change to the published timetable.
export const EARLY_DEPARTURE_MS=5*60000;
// Stable per dated flight, no Math.random: same forecast, replay and reload.
export function departureSlot(routeId,scheduled){
 let h=2166136261;
 for(const ch of routeId+":"+scheduled){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}
 h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);h^=h>>>16;
 return scheduled-((h>>>0)%6)*60000;
}
export function earlyTurnaroundEligible(tail,scheduled,attempt,configuredAt){
 // For now only a completed full inbound turnaround demonstrates readiness.
 // Arrival-only cleanup or newly acquired aircraft do not prove boarding complete.
 return !!tail?.last&&!tail.service&&!tail.last.groundArrival?.blocked&&
  Number.isFinite(tail.readyAt)&&tail.last.arrival<=attempt&&tail.readyAt<=attempt&&
  attempt>=scheduled-EARLY_DEPARTURE_MS&&attempt<scheduled&&
  (configuredAt==null||configuredAt<=attempt);
}
export function departureAttemptTimes(routeId,scheduled,from,until){
 const attempts=[];
 for(let at=departureSlot(routeId,scheduled);at<=scheduled;at+=60000)if(at>from&&at<=until)attempts.push(at);
 return attempts;
}
