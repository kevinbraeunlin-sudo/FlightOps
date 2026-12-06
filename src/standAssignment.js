import {gateProfileStands} from "./airportPreferences.js";
import {nextOccurrence} from "./schedule.js";
// Stable pseudorandom order for one allocation event. Never use Math.random in replay.
export function standLottery(seed,id){
 let h=2166136261;for(const ch of String(seed)+"|"+String(id)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}
 h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);return (h^(h>>>16))>>>0;
}
export function compareStandLottery(a,b,seed){return standLottery(seed,a.id)-standLottery(seed,b.id)||(a.id<b.id?-1:a.id>b.id?1:0);}
// Only explicit linked legs, not speculative assignment to an arbitrary flight.
// A next-leg preference is secondary to explicit arrival preferences.
export function linkedDepartureStands(profile,airportId,routeId,modelId,eta){
 if(routeId==null||!Number.isFinite(eta))return [];
 const current=(profile.routes||[]).find(r=>r.id===routeId);if(!current||current.destination?.id!==airportId)return [];
 const options=(profile.routes||[]).filter(r=>r.enabled&&r.origin?.id===airportId&&r.modelIds?.includes(modelId)&&(r.predecessorId===routeId||r.returnOfId===routeId||current.returnOfId===r.id));
 let best=null;
 for(const r of options){try{const n=nextOccurrence(r,eta,profile.blockHistory||[]);if(n&&n.departure<=eta+86400000&&(!best||n.departure<best.departure||n.departure===best.departure&&r.id<best.id))best={departure:n.departure,id:r.id};}catch{}}
 return best?gateProfileStands(profile,airportId,best.id,"departure"):[];
}
