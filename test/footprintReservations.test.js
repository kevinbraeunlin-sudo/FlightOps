import test from "node:test";import assert from "node:assert/strict";
import {aircraftFootprint} from "../src/aircraftFootprints.js";
import {footprintWindowConflict,createFootprintPlanner,groundFootprintWindows} from "../src/footprintReservations.js";
import {pinchMap} from "../src/labMapGestures.js";
import {buildGroundPlan} from "../src/groundMovement.js";
import {offset} from "../src/runwayPlanning.js";
const box=(x,y,h=90)=>aircraftFootprint({x,y,heading:h,lengthM:37.57,wingspanM:35.8});
const row=(x,y,start=0,end=1000,h=90)=>({start,end,shape:box(x,y,h)});
test("space and time must overlap, independent of junction ID",()=>{assert.equal(footprintWindowConflict([row(0,0)],0,[row(100,0)],0),null);assert.equal(footprintWindowConflict([row(0,0)],0,[row(0,0)],1000),null);assert.ok(footprintWindowConflict([row(0,0)],0,[row(0,0,0,1000,0)],500));assert.equal(footprintWindowConflict([row(0,0)],0,[row(0,60)],0),null);});
test("actual planned ground paths detect crossing and allow separated parallel lanes",()=>{const o={lat:48.69,lng:9.22},data={...o},airport={id:1};const make=(a,b)=>{const g={version:4,modelId:"a320neo",points:[a,b],speedKt:22.5,departure:{mode:"rollout"},dynamicsVersion:1};g.durationMs=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,1).durationMs;return g;};const g=make(offset(o,270,.1),offset(o,90,.1)),cross=make(offset(o,180,.1),offset(o,0,.1)),parallel=make(offset(g.points[0],0,.06),offset(g.points[1],0,.06)),planner=createFootprintPlanner({1:data});const flights=p=>[{aircraftId:2,origin:airport,destination:{id:2},departure:0,arrival:3600000,groundDeparture:p}];assert.ok(planner.check(g,0,1,1,flights(cross)));assert.equal(planner.check(g,0,1,1,flights(parallel)),null);assert.equal(planner.check(g,100000,1,1,flights(cross)),null);});
test("mixed traffic reservation includes departure tractor only during pushback and coupling",()=>{
 const o={lat:48.69,lng:9.22},join=offset(o,180,60/1852),end=offset(join,0,350/1852);
 const g={version:4,modelId:"a320neo",points:[join,end],speedKt:22.5,departure:{mode:"pushback",side:"straight",reverse:[o,join],tugServiceVersion:1},dynamicsVersion:1};
 const plan=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,1);g.durationMs=plan.durationMs;
 const plain=groundFootprintWindows(g,o,false),mixed=groundFootprintWindows(g,o,false,true);
 assert.ok(plain?.length&&mixed?.length);assert.equal(mixed.length,plain.length);
 for(let i=0;i<plain.length;i++){
  const a=plain[i],b=mixed[i];assert.equal(a.start,b.start);assert.equal(a.end,b.end);
  if(a.end<=plan.reverse.durationMs+1e-6)assert.ok(b.shape.halfLength>a.shape.halfLength+4);
  else if(a.start>=plan.reverse.durationMs-1e-6)assert.deepEqual(a,b);
 }
 assert.deepEqual(groundFootprintWindows(g,o,false),plain);
 const rollout={...g,departure:{mode:"rollout"}};rollout.durationMs=buildGroundPlan(rollout.points,rollout.speedKt,4,rollout.modelId,rollout.departure,1).durationMs;
 assert.deepEqual(groundFootprintWindows(rollout,o,false,true),groundFootprintWindows(rollout,o,false));
});
test("pinch anchors geographic point under moving fingers and clamps zoom",()=>{const start={zoom:2,center:{x:50,y:-25},mid:{x:40,y:20},distance:100};const current={mid:{x:55,y:35},distance:200},next=pinchMap(start,current,.1);assert.equal(next.zoom,4);assert.equal(next.pan.x+current.mid.x/.4,start.center.x+start.mid.x/.2);assert.equal(next.pan.y+current.mid.y/.4,start.center.y+start.mid.y/.2);assert.equal(pinchMap(start,{...current,distance:2000},.1).zoom,18);});

test("adjacent overlapping envelopes combine into one conflict window",()=>{const hit=footprintWindowConflict([row(0,0,0,1000),row(0,0,1000,2000)],0,[row(0,0,0,1500),row(0,0,1500,2500)],0);assert.deepEqual(hit,{candidate:{start:0,end:2000},committed:{start:0,end:2500}});});

test("AFC does not fall back to junction locks on unsupported geometry",()=>{const p=createFootprintPlanner({});const g={durationMs:1000};const h=p.check(g,100,1,1,[]);assert.equal(p.footprints,true);assert.equal(h.unsupported,true);assert.equal(h.candidate.node,"afc:unsupported");assert.equal(h.candidate.end,1100);});
