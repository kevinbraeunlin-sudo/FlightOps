import test from "node:test";
import assert from "node:assert/strict";
import {liveGroundPath,livePose} from "../src/liveAircraftGround.js";
import {offset} from "../src/runwayPlanning.js";
import {towTugHeading} from "../src/towTugPose.js";
const o={lat:48.35,lng:11.78},p=(a,h,m)=>offset(a,h,m/1852),delta=(a,b)=>(b-a+540)%360-180;
test("nose trajectory articulates in the correct direction in right and left forward turns",()=>{
 for(const sign of [1,-1]){
  const mid=p(o,0,100),end=p(mid,sign*90,100),path=liveGroundPath([o,mid,end],"a320neo",22.5),curve=path.parts.find(r=>r.p.control);assert.ok(curve);
  const s=(curve.start+curve.end)/2,h=livePose(path,s).heading,t=towTugHeading(path,s,"a320neo");
  assert.ok(sign*delta(h,t)>1);assert.ok(Math.abs(delta(h,t))<=45);
  assert.ok(Math.abs(delta(livePose(path,0).heading,towTugHeading(path,0,"a320neo")))<.1);
  const reverse=liveGroundPath([o,mid,end],"a320neo",22.5,true),r=reverse.parts.find(x=>x.p.control),at=(r.start+r.end)/2;
  const d=delta(livePose(reverse,at).heading,towTugHeading(reverse,at,"a320neo"));assert.ok(Number.isFinite(d)&&Math.abs(d)<=45);
 }
});
