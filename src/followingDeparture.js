import {expandUndirectedEdges} from "./standConnectionRepairs.js";
import {taxiDynamics} from "./taxiDynamics.js";
import {getAircraft} from "./aircraft.js";
import {groundDeparturePosition,withTaxiControl} from "./groundMovement.js";
import {groundArrivalPosition} from "./groundArrival.js";
import {groundOccupancy} from "./groundOccupancy.js";
import {followingGap,FOLLOW_BRAKE} from "./followingTraffic.js";
import {TAXI_SCALES} from "./taxiOutTiming.js";
import {distance} from "./runwayPlanning.js";
// First live integration: prospective, sampled checks only, no dynamic
// trajectory replacement, junction or runway clearance. Preserve committed flights.
const SAMPLE=1000,MAX_CHECKS=12000;
const length=id=>getAircraft(id)?.lengthM;
const headingDelta=(a,b)=>Math.abs((a-b+540)%360-180);
const intersects=(a,b)=>a.some(x=>b.has(x));
export function followingDeparture(g,departure,airport,runway,aircraftId,flights,data){
 if(!g||![3,4].includes(g.version)||!g.taxiRoute?.edges?.length||!data?.graph||!Number.isFinite(length(g.modelId)))return {ground:g,status:"unsupported"};
 const edges=new Set(expandUndirectedEdges(g.taxiRoute.edges,data)),peers=[];
 for(const f of flights||[]){
  if(f.aircraftId==null||f.aircraftId===aircraftId)continue;
  for(const [a,other,start,arrival] of [[f.origin,f.groundDeparture,f.departure,false],[f.destination,f.groundArrival,f.arrival-(f.groundArrival?.durationMs||0),true]]){
   if(a?.id!==airport.id||!other?.taxiRoute?.edges?.length||other.blocked||!Number.isFinite(start)||!Number.isFinite(other.durationMs)||start+other.durationMs<=departure||start>=departure+45*60000||(!g.runwayHold&&!other.runwayHold&&!intersects(expandUndirectedEdges(other.taxiRoute.edges,data),edges))||!Number.isFinite(length(other.modelId)))continue;
   peers.push({f,other,start,end:start+other.durationMs,arrival,lengthM:length(other.modelId),shared:intersects(expandUndirectedEdges(other.taxiRoute.edges,data),edges),cache:new Map()});
  }
 }
 if(!peers.length)return {ground:g,status:"clear"};
 const braking=g=>taxiDynamics(g.modelId,g.dynamicsVersion??0).deceleration*((g.trafficControl?.scale??100)/100)**2;
 const envelope=(a,b,la,lb,candidate,other)=>followingGap({lengthM:la},{lengthM:lb})+Math.max(a.groundSpeedKt,b.groundSpeedKt)*.514444*SAMPLE/1000+Math.abs((a.groundSpeedKt*.514444)**2-(b.groundSpeedKt*.514444)**2)/(2*Math.min(braking(candidate),braking(other),FOLLOW_BRAKE));
 let budget=MAX_CHECKS;
 function clear(candidate){
  const flight={origin:airport,runwayPlan:{departure:runway},departure,groundDeparture:candidate};
  const end=departure+candidate.durationMs,cache=new Map();
  for(const p of peers){
   const from=Math.max(departure,p.start),to=Math.min(end,p.end);
   if(from>=to)continue;
   for(let at=from;at<to;at+=SAMPLE){
    if(--budget<0)return null;
    let a=cache.get(at);if(!a){a=groundDeparturePosition(flight,at);cache.set(at,a);}
    if(!["Taxi-out","Hold short","Line-up"].includes(a.phase))continue;
    let b=p.cache.get(at);if(!b){b=p.arrival?groundArrivalPosition(p.f,at):groundDeparturePosition(p.f,at);p.cache.set(at,b);}
    if(!["Taxi-out","Taxi-in","Hold short","Line-up"].includes(b.phase))continue;
    const holding=a.phase==="Hold short"||b.phase==="Hold short";
    if(!holding&&(!p.shared||a.phase!=="Taxi-out"||!["Taxi-out","Taxi-in"].includes(b.phase)||headingDelta(a.heading,b.heading)>=45))continue;
    const d=distance(a,b)*1852,required=envelope(a,b,length(g.modelId),p.lengthM,candidate,p.other);
    if(d>required)continue;
    if(holding)return false;
    // Confirm both positions belong to the same recorded mapped segment.
    const markers=[{...a,id:1,motionFlight:flight},{...b,id:2,motionFlight:p.f}];
    const state=groundOccupancy(markers,{[airport.id]:data},at);
    const [x,y]=state.aircraft;
    if(x?.edge&&x.edge===y?.edge)return false;
   }
  }
  return true;
 }
 const baseline=clear(g);if(baseline===true)return {ground:g,status:"clear"};
 if(baseline===null)return {ground:null,status:"budget"};
 if(g.runwayHold)return {ground:null,status:"wait"};
 for(const scale of TAXI_SCALES){
  let candidate;try{candidate=withTaxiControl(g,scale);}catch{continue;}
  const result=clear(candidate);
  if(result===true)return {ground:candidate,status:"regulated"};
  if(result===null)return {ground:null,status:"budget"};
 }
 return {ground:null,status:"wait"};
}
