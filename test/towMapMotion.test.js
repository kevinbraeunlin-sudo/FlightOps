import test from "node:test";
import assert from "node:assert/strict";
import {createTowMotionSampler,towMotionSnapshot} from "../src/towMapMotion.js";
import {liveGroundPath,livePose} from "../src/liveAircraftGround.js";
import {offset,distance} from "../src/runwayPlanning.js";
import {towTugHeading} from "../src/towTugPose.js";
import {groundVehicleMarker} from "../src/groundVehicleMap.js";
const origin={lat:48.35,lng:11.78},p=(a,h,m)=>offset(a,h,m/1852);
const mid=p(origin,0,100),end=p(mid,90,100),path=liveGroundPath([origin,mid,end],"a320neo",22.5),curve=path.parts.find(r=>r.p.control);
const paths=[path],clock={epoch:"a",rate:1,towRunning:true};
const marker=(s,at,engagement=1,leg=0,ps=paths)=>{
 const path=ps[leg],j={airportId:1,aircraftId:1,requestedAt:0,leg,s,v:2,plan:{paths:ps}};
 return {id:1,modelId:"a320neo",phase:"Under tow",...livePose(path,s,2),towMotion:towMotionSnapshot(j,at),towEngagement:engagement,towTugHeading:towTugHeading(path,s,"a320neo")};
};
test("shared sampler follows confirmed curved path and gives both layers the same pose without extrapolation",()=>{
 const sample=createTowMotionSampler(),s0=curve.start+1,s1=curve.end-1,a=marker(s0,0),b=marker(s1,1000);
 assert.equal(sample(a,clock,0),a);
 const start=sample(b,clock,1000);assert.ok(distance(start,a)*1852<.001);
 const h=sample(b,clock,1500),expected=livePose(path,(s0+s1)/2,2);
 assert.ok(distance(h,expected)*1852<.001);assert.ok(Math.abs(h.heading-expected.heading)<.001);
 const second=sample({...b,tugStandPreview:true},clock,1500);assert.equal(second.lat,h.lat);assert.equal(second.heading,h.heading);
 assert.deepEqual(groundVehicleMarker(second),groundVehicleMarker(h));
 const done=sample(b,clock,2000);assert.equal(done.lat,b.lat);assert.equal(sample(b,clock,9000).lat,b.lat);
 assert.equal(sample(b,{...clock,towRunning:false},1600),b);
});
test("docking progress, acceleration and time epoch use confirmed snapshots",()=>{
 const sample=createTowMotionSampler(),a=marker(0,0,0),b=marker(0,2000,1),c={...clock,rate:10};
 sample(a,c,0);sample(b,c,200);assert.equal(sample(b,c,300).towEngagement,.5);
 assert.equal(sample(b,c,400).towEngagement,1);
 assert.equal(sample(b,{...c,epoch:"b"},401),b);
});
test("completed tow is removed from interpolation cache even when marker disappears",()=>{
 const sample=createTowMotionSampler(),a=marker(1,0),b=marker(21,1000),c={...clock,rate:10};
 sample(a,c,0);sample(b,c,100);sample.retain([b]);
 const halfway=sample(b,c,150);
 assert.ok(distance(halfway,b)*1852>1);
 assert.equal(sample({...b,tugStandPreview:true},c,150).tugStandPreview,true);
 sample.retain([{...b,towMotion:undefined}]);
 assert.equal(sample(b,c,150),b);
 sample.retain([]);
 assert.equal(sample(a,c,200),a);
});
test("interpolation crosses a stopped reverse-to-forward leg boundary on the mapped paths",()=>{
 const reverse=liveGroundPath([origin,mid],"a320neo",22.5,true),forward=liveGroundPath([mid,origin],"a320neo",22.5),ps=[reverse,forward];
 const a=marker(reverse.length-2,0,1,0,ps),b=marker(2,1000,1,1,ps),sample=createTowMotionSampler();
 sample(a,clock,0);sample(b,clock,1000);
 assert.ok(distance(sample(b,clock,1500),mid)*1852<.01);
 assert.ok(distance(sample(b,clock,1750),livePose(forward,1))*1852<.01);
});
