import test from "node:test";
import assert from "node:assert/strict";
import {runwaySegmentIntervals} from "../src/runwayMotionWindows.js";
import {groundPrimitivePosition,buildSmoothGroundPlan} from "../src/smoothGroundMotion.js";
const p=(x,y)=>({lat:y/111195,lng:x/111195});
const a=p(0,0),b=p(2000,0),margin=80;
const primitive={a:p(0,-400),b:p(0,0),control:null,length:400,h0:0};
const segment=(from,to,start,end,v0,v1)=>({p:primitive,from,to,start,end,v0,v1});
const windows=s=>runwaySegmentIntervals(s,a,b,margin,groundPrimitivePosition);
test("far taxi and stationary upstream hold do not claim runway",()=>{
 assert.deepEqual(windows(segment(0,200,0,20,10,10)),[]);
 assert.deepEqual(windows(segment(200,200,20,120,0,0)),[]);
 assert.deepEqual(windows(segment(200,300,120,130,10,10)),[]);
});
test("long straight approach reserves only actual protection entry",()=>{
 const [w]=windows(segment(0,400,0,40,10,10));
 assert.ok(Math.abs(w.start-32)<1e-6);assert.equal(w.end,40);
});
test("accelerating approach uses physical distance instead of linear time",()=>{
 const [w]=windows(segment(0,400,0,80,0,10));
 assert.ok(Math.abs(w.start-80*Math.sqrt(.8))<1e-6);
});
test("hold within runway protection remains reserved, unknown geometry fails closed",()=>{
 assert.deepEqual(windows(segment(350,350,10,70,0,0)),[{start:10,end:70}]);
 assert.equal(windows({...segment(0,400,0,40,10,10),from:undefined}),null);
});
test("mapped smooth departure reaches holding point before runway window",()=>{
 const points=[p(300,-600),p(300,0),p(380,0)];
 const plan=buildSmoothGroundPlan(points,25,"a320neo",false,"forward",1,1,{version:1,partIndex:0,fraction:.75,waitMs:60000});
 const hold=plan.segments.find(s=>s.phase==="Hold short");
 assert.ok(hold);assert.deepEqual(windows(hold),[]);
 const rows=plan.segments.flatMap(s=>windows(s));
 assert.ok(rows.length>0);assert.ok(rows[0].start>hold.end);
});
