import {distance,phaseTimes,departureMotion} from "./runwayPlanning.js";
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),lerp=(a,b,t)=>a+(b-a)*clamp(t,0,1);
const elev=a=>Number.isFinite(a?.elevationFt)?a.elevationFt:null;
// Display-only estimated vertical profile. Not a terrain model or measured altitude.
export function flightTelemetry(f,now,p){
 const start=elev(f.origin),end=elev(f.destination),msl=start!==null&&end!==null;
 const origin=msl?start:0,destination=msl?end:0,elapsed=Math.max(0,(now-f.departure)/60000),remaining=Math.max(0,(f.arrival-now)/60000);
 const cruise=Math.max(origin,destination)+clamp(Math.round(distance(f.origin,f.destination)*140/1000)*1000,6000,35000);
 const dep=f.runwayPlan?.departure,arr=f.runwayPlan?.arrival,rotationMinutes=dep?departureMotion(dep).seconds/60:0;
 const climbAlt=t=>Math.min(cruise,origin+Math.max(0,t-rotationMinutes)*2200);
 const approachStart=f.runwayPlan?phaseTimes(f).approachStart:f.arrival-Math.min(20*60000,(f.arrival-f.departure)*.4);
 const approachAlt=Math.max(destination+3800,climbAlt((approachStart-f.departure)/60000));
 let altitude;
 const q=p.phaseProgress??0;
 switch(p.phase){
 case "Takeoff":altitude=origin;break;
 case "Climb":altitude=climbAlt(elapsed);break;
 case "Approach":altitude=lerp(approachAlt,destination+(arr?4200:0),q);break;
 case "Downwind":altitude=lerp(destination+4200,destination+3800,q);break;
 case "Base":altitude=destination+3800;break;
 case "Final":altitude=destination+3800*(1-q);break;
 case "Landing":altitude=destination;break;
 default:altitude=f.runwayPlan?climbAlt(elapsed):Math.max(Math.min(origin,destination),Math.min(climbAlt(elapsed),destination+remaining*1800));break;
 }
 const ground=["Takeoff","Landing","Pushback","Taxi-out","Line-up","Taxi-in"].includes(p.phase),field=["Climb","Takeoff"].includes(p.phase)?origin:destination;
 return {...p,airborne:!ground&&(p.airborne??true),aglFt:ground?0:Math.max(0,altitude-field),altitudeFt:Math.round(altitude),altitudeReference:msl?"MSL":"REL",altitudeEstimated:true};
}
export function aircraftLabel(a,zoom){
 if(a.parked)return zoom<12?"":a.registration+" · "+a.standLabel+(a.preparation?"\n"+a.preparation.number+" · "+a.preparation.route+"\n"+(a.preparation.provisional?"Planned ":"Dep ")+a.preparation.label:"")+(a.turnaround?"\n"+a.turnaround.label+(a.preparation?" service":""):"");
 const main=zoom<4?a.number:a.number+" · "+a.route;
 if(zoom<8)return main;
 const phase=(a.phase||"En route")+(a.runway?" "+a.runway:"");
 const speed=Number.isFinite(a.groundSpeedKt)?Math.round(a.groundSpeedKt)+(a.motionSource?" kt GS":" kt"):"— kt";
 const alt=Number.isFinite(a.altitudeFt)?"~"+Math.round(a.altitudeFt/100)*100+" ft"+(a.altitudeReference==="REL"?" rel.":""):"— ft";
 const towHold=a.groundTowActive&&(a.phase==="Holding"||a.towHoldReason?.startsWith("Tow paused:"))?(a.towBlockerRegistration?"\nBlocked by "+a.towBlockerRegistration:"")+(a.towHoldReason?"\n"+a.towHoldReason:""):"";
 return main+"\n"+phase+" · "+speed+" · "+alt+towHold+(a.motionSource==="legacy"?" · Legacy":a.motionSource==="performance"&&Number.isFinite(a.indicatedSpeedKt)?"\n"+Math.round(a.indicatedSpeedKt)+" kt IAS · PERF":"");
}
