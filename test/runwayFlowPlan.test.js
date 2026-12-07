import test from "node:test";import assert from "node:assert/strict";
import {updateFlowPlan,flowAt,flowWindowAllowed,validateFlowPlans,flowSelectionEnvironment} from "../src/runwayFlowPlan.js";
import {airportRunwaySelection,offset} from "../src/runwayPlanning.js";
const min=60000,t=Date.UTC(2026,11,7,10),flows=[{code:"08",heading:80},{code:"26",heading:260}];
const step=(p,at,direction,speed=12,drainUntil=()=>at,observedAt=at)=>updateFlowPlan(p,{airportId:1,flows,wind:{direction,speedKt:speed,observedAt},wall:at,now:at,drainUntil});
test("transient, weak, duplicate and variable observations never schedule a change",()=>{
 let p=step(null,t,80);p=step(p,t+min,260,2);assert.equal(p.candidate,null);
 p=step(p,t+10*min,260);assert.equal(p.candidate,"26");assert.equal(p.switchAt,null);
 assert.deepEqual(step(p,t+40*min,260,12,undefined,t+10*min),p);
 p=step(p,t+20*min,null);assert.equal(p.candidate,null);assert.equal(p.active,"08");
});
test("persistent change announces future flow after last committed reservation; taxi before switch may use new flow if runway window is later",()=>{
 let p=step(null,t,80);p=step(p,t+10*min,260);p=step(p,t+40*min,260,12,()=>t+65*min);
 assert.equal(p.switchAt,t+65*min);assert.equal(flowAt(p,t+64*min),"08");assert.equal(flowAt(p,t+65*min),"26");
 assert.equal(flowWindowAllowed(p,"08",t+60*min,t+65*min),true);
 assert.equal(flowWindowAllowed(p,"08",t+60*min,t+66*min),false);
 assert.equal(flowWindowAllowed(p,"26",t+64*min,t+66*min),false);
 assert.equal(flowWindowAllowed(p,"26",t+65*min,t+66*min),true);
 assert.deepEqual(validateFlowPlans(JSON.parse(JSON.stringify([p]))),[p]);
 assert.deepEqual(step(p,t+50*min,80),p);
 const n=step(p,t+65*min,260);assert.equal(n.active,"26");assert.equal(n.switchAt,null);
});
test("time-specific selection preserves configured runway permissions and actual METAR",()=>{
 const a={id:1,ident:"EDDM",lat:48.35,lng:11.75},opposite=offset(a,80,2),runways=[{le:"08L",he:"26R",lePoint:a,hePoint:opposite,lengthFt:13000,surface:"CON"}];
 const profile={airportPreferences:[{airportId:1,operatingConfigurations:[{flow:"08",runways:[{end:"08L",departure:true,arrival:true}]},{flow:"26",runways:[{end:"26R",departure:true,arrival:true}]}]}]};
 let p=step(null,t,80);p=step(p,t+10*min,260);p=step(p,t+40*min,260);
 const env={wall:t+40*min,runways:{1:runways},winds:{1:{direction:260,speedKt:12,observedAt:t+40*min,gustKt:null,raw:"TEST"}},flowPlans:[p]};
 const timed=flowSelectionEnvironment(env,p.switchAt-1,p.switchAt);
 const dep=airportRunwaySelection(a,80,"departure",timed,profile,"a320neo"),arr=airportRunwaySelection(a,80,"arrival",timed,profile,"a320neo");
 assert.equal(dep.runways[0].ident,"08L");assert.equal(dep.runways[0].wind.direction,260);assert.equal(arr.runways[0].ident,"26R");
});
