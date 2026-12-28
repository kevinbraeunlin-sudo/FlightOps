import {DAY} from "./dispatchConstants.js";
import {distance} from "./runwayPlanning.js";
export const DEPARTURE_PLAN_RETRY_MS=15*60000;
export const BLOCKED_DEPARTURE_MAX_DELAY_MS=DAY;
// A failed preflight planning attempt is not a movement. Never restart a
// pushback or taxi that has already begun, nor move an aircraft to a new stand.
export function departurePlanRetryEligible(t,r,parked){
 const g=r?.groundPreview;
 if(t?.phase!=="Ready for departure"||!r?.actual||r.actual.OUT!=null||r.flightPlan?.status==="Blocked"||g?.stage!=="Blocked"||g.reason!=="No valid mapped pushback or forward exit"||g.motion||g.tugService||g.reverse||g.taxi||g.release||g.tower||g.landing||g.departure||g.center||g.approach||!parked?.position||!g.stand||g.stand.id!==parked.id)return false;
 const a=g.stand,b=parked;
 const same=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&distance(p,b.position)*1852<=.1;
 const heading=h=>Number.isFinite(h)&&Number.isFinite(b.heading)&&Math.abs((h-b.heading+540)%360-180)<=2;
 return same(a.position)&&heading(a.heading)&&(!g.pose||same(g.pose)&&heading(g.pose.heading)&&g.pose.groundSpeedKt<=.02&&!g.pose.airborne);
}
export function blockedDepartureExpired(t,r,parked,at){
 return Number.isSafeInteger(r?.scheduled)&&at>=r.scheduled+BLOCKED_DEPARTURE_MAX_DELAY_MS&&departurePlanRetryEligible(t,r,parked);
}
export function departurePlanWakeAt(t,r,parked,now,step,expiry=false){
 if(t?.phase!=="Ready for departure"||!r||!Number.isFinite(r.scheduled))return null;
 if(!r.groundPreview)return Math.max(now+step,r.scheduled);
 if(!departurePlanRetryEligible(t,r,parked))return null;
 if(expiry&&blockedDepartureExpired(t,r,parked,now))return null;
 const wake=Math.max(now+step,r.scheduled,r.groundPreview.departureRetryAt??now);
 return expiry?Math.min(wake,r.scheduled+BLOCKED_DEPARTURE_MAX_DELAY_MS):wake;
}
