// Estimated simulation cost, not a measured taxi time or operational clearance.
import {groundSpeedProfile,groundCurveSpeed} from "./groundSpeedProfiles.js";
import {taxiDynamics} from "./taxiDynamics.js";
const KT=1852/3600,rad=Math.PI/180;
function heading(a,b){
 const p=a.lat*rad,q=b.lat*rad,d=(b.lon-a.lon)*rad;
 return Math.atan2(Math.sin(d)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(d))/rad;
}
export function smartTaxiProfile(modelId,speedKt){
 if(!groundSpeedProfile(modelId)||!Number.isFinite(speedKt)||speedKt<20||speedKt>25)return null;
 const dynamics=taxiDynamics(modelId,1);
 return {modelId,speedKt,straightKt:Math.min(speedKt,dynamics.straightKt),...{acceleration:dynamics.acceleration,deceleration:dynamics.deceleration}};
}
// The extra time approximates slowing around the mapped corner, using the
// existing type-specific curve cap and acceleration/deceleration calibration.
// All costs are nonnegative and expressed as equivalent straight-line metres.
export function smartTurnCost(profile,a,b,c,incomingM,outgoingM){
 if(!a||!b||!c)return 0;
 const angle=Math.abs((heading(b,c)-heading(a,b)+540)%360-180);
 if(angle>135)return Infinity; // same reversal limit as the smooth-path builder
 if(angle<3)return 0;
 const cut=Math.min(25,incomingM*.35,outgoingM*.35);
 if(!(cut>0))return Infinity;
 const radius=cut*Math.cos(angle*rad/2)**2/Math.max(1e-6,Math.sin(angle*rad/2));
 const straight=profile.straightKt*KT;
 const curve=Math.max(.5,Math.min(straight,groundCurveSpeed(profile.modelId,angle,radius,profile.speedKt)*KT));
 const delta=straight-curve;
 // Approximate acceleration loss above the straight-travel time. This is a
 // ranking heuristic; actual movement remains the existing physical planner.
 const accelerationLoss=delta*delta/(2*straight)*(1/profile.acceleration+1/profile.deceleration);
 const curveLoss=cut*(1/curve-1/straight);
 return straight*(accelerationLoss+curveLoss);
}
export function smartTaxiEdgeCost(profile,nodes,previous,edge,crossesRunway=false){
 const extra=previous?smartTurnCost(profile,nodes[previous.from],nodes[edge.from],nodes[edge.to],previous.lengthM,edge.lengthM):0;
 // Provisional crossing delay, not permission to enter the runway.
 return edge.lengthM+extra+(crossesRunway?20*profile.straightKt*KT:0);
}
export function estimatedTaxiSeconds(profile,equivalentMetres){return equivalentMetres/(profile.straightKt*KT);}
