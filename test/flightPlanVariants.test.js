import test from "node:test";
import assert from "node:assert/strict";
import {selectFlightPlan,validateFlightPlanVariant,initWaypointProgress,advanceWaypointProgress,variantExecutionIssues} from "../src/flightPlanVariants.js";
import {beginDeparture,stepDeparture} from "../src/progressiveDeparture.js";
import {makeCenterHandoff} from "../src/progressiveDepartureControl.js";
import {offset,distance} from "../src/runwayPlanning.js";
const origin={id:1,lat:48.69,lng:9.22},destination={id:2,...offset(origin,90,100)},route={origin,destination};
const leg=(id,point,more={})=>({id,fixIdent:id,phase:"enroute",type:"DF",point,...more});
const variant=(id,more={})=>({version:1,id,revision:"1",label:id,originId:1,destinationId:2,source:"synthetic",legs:[leg("FIX1",offset(origin,90,3)),leg("FIX2",offset(origin,45,20))],...more});
test("stable per-flight weighted selection is independent of collection order and filters disabled/incompatible variants",()=>{
 const variants=[variant("a"),variant("b",{weight:3}),variant("c",{enabled:false}),variant("d",{modelIds:["a380-800"]})];
 const seen=new Set();
 for(let i=0;i<100;i++){
  const key="1:"+(i*86400000),a=selectFlightPlan({...route,flightPlanVariants:variants},key,"a320neo",0),b=selectFlightPlan({...route,flightPlanVariants:[...variants].reverse()},key,"a320neo",0);
  assert.equal(a.status,"Selected");assert.equal(a.variant.id,b.variant.id);seen.add(a.variant.id);
 }
 assert.deepEqual([...seen].sort(),["a","b"]);
 const a=selectFlightPlan({...route,flightPlanVariants:[variants[0]]},"1:0","a320neo",0);
 variants[0].legs[0].fixIdent="Changed";assert.equal(a.variant.legs[0].fixIdent,"FIX1");
});
test("valid typed constraints are preserved but cannot be silently executed; direct fallback is explicit",()=>{
 const v=variant("a",{legs:[leg("FIX",origin,{altitude:{kind:"window",reference:"MSL",min:4000,max:6000},speed:{kind:"max",unit:"IAS",value:220}})]});
 assert.equal(validateFlightPlanVariant(v,route).legs[0].altitude.min,4000);
 assert.ok(variantExecutionIssues(validateFlightPlanVariant(v,route)).length);
 assert.equal(selectFlightPlan({...route,flightPlanVariants:[v]},"1:0","a320neo",0).status,"Blocked");
 assert.equal(selectFlightPlan({...route,flightPlanVariants:[v],allowDirectFallback:true},"1:0","a320neo",0).status,"Direct");
 assert.equal(selectFlightPlan(route,"1:0","a320neo",0).status,"Direct");
 assert.throws(()=>validateFlightPlanVariant({...v,destinationId:1},route));
 assert.throws(()=>validateFlightPlanVariant(variant("bad",{legs:[leg("X",origin,{altitude:{kind:"window",reference:"MSL",min:6000,max:4000}})]}),route));
});
test("waypoint capture is ordered, uses actual pose and preserves separate leg IDs even with matching fix names",()=>{
 const v=variant("a",{legs:[leg("leg1",origin,{fixIdent:"DUP"}),leg("leg2",offset(origin,90,3),{fixIdent:"DUP"})]});
 const selected=selectFlightPlan({...route,flightPlanVariants:[v]},"1:0","a320neo",0),p=initWaypointProgress(selected);
 assert.equal(advanceWaypointProgress(p,v.legs[1].point,1000),p);
 const actual=offset(origin,90,.1),q=advanceWaypointProgress(p,actual,1000);
 assert.equal(q.nextIndex,1);assert.deepEqual(q.passed[0].position,actual);
 assert.equal(advanceWaypointProgress(q,actual,2000),q);
 assert.equal(advanceWaypointProgress(q,v.legs[1].point,3000).nextIndex,2);
});
test("actual Departure motion follows a first fix, persists remaining legs across replay and transfers them to Center",()=>{
 const v=variant("a"),selected=selectFlightPlan({...route,flightPlanVariants:[v]},"1:0","a320neo",0);
 const start={...origin,heading:90,groundSpeedKt:180,altitudeFt:3200,aglFt:2000,airborne:true};
 const d=beginDeparture(start,"a320neo",0,destination,selected);
 const run=(departure,pose,until)=>{for(let at=departure.lastAt+1000;at<=until&&departure.stage==="Climb";at+=1000)({departure,pose}=stepDeparture(departure,pose,"a320neo",at));return {departure,pose};};
 const halfway=run(d,start,100000);assert.ok(halfway.departure.waypointProgress.nextIndex>=1);
 assert.ok(distance(halfway.departure.waypointProgress.passed[0].position,v.legs[0].point)<=.25);
 const replay=JSON.parse(JSON.stringify(halfway)),end=run(d,start,600000);
 assert.deepEqual(run(replay.departure,replay.pose,600000),end);assert.equal(end.departure.stage,"Complete");
 const h=makeCenterHandoff({tail:{id:1,modelId:"a320neo",flightKey:"1:0"},record:{routeId:1,actual:{OFF:0},flightPlan:selected},departure:end.departure,pose:end.pose,at:end.departure.completedAt});
 assert.equal(h.flightPlan.variant.id,"a");assert.deepEqual(h.waypointProgress,end.departure.waypointProgress);assert.notEqual(h.waypointProgress,end.departure.waypointProgress);
});
