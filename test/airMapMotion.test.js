import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createAirMotionSampler} from "../src/airMapMotion.js";
import {animatedAircraft,hasAnimatedMotion} from "../src/aircraftMotion.js";
import {beginCenter,stepCenter} from "../src/progressiveCenter.js";
import {distance,offset,interpolate} from "../src/runwayPlanning.js";
const fixture=JSON.parse(readFileSync(new URL("./fixtures/mmmx-legacy-gate67-geometry.json",import.meta.url),"utf8"));
const origin=fixture.origin,destination=fixture.destination,at=Date.UTC(2026,11,24,10);
const initial={...offset(origin,60,30),heading:60,groundSpeedKt:310,altitudeFt:14000,aglFt:14000-origin.elevationFt,airborne:true};
const marker=(pose,t,key="1:"+at)=>({id:1,modelId:"787-9",...pose,airMotion:{key,at:t}});
const clock={epoch:"a",rate:1,airRunning:true,at,wall:0,running:false};
function checkpoints(){
 let pose=initial,center=beginCenter({status:"Awaiting Center",at,modelId:"787-9",flightKey:"1:"+at,routeId:1,actualOff:at-1000,pose,destination},destination,"787-9",at);
 const list=[marker(pose,at)];
 for(let i=1;i<=15;i++){({center,pose}=stepCenter(center,pose,at+i*1000));if(i%5===0)list.push(marker(pose,at+i*1000));}
 return list;
}
test("real airport route and production Center poses interpolate continuously between confirmed checkpoints",()=>{
 const [a,b,c]=checkpoints(),s=createAirMotionSampler(),cl={...clock,airSampler:s};
 assert.equal(s(a,cl,0),a);
 assert.ok(hasAnimatedMotion([a],cl));assert.ok(!hasAnimatedMotion([a],{...cl,airRunning:false}));
 const from=s(b,cl,5000),mid=animatedAircraft(b,cl,7500),end=s(b,cl,10000);
 assert.ok(distance(from,a)<1e-8);
 assert.ok(distance(mid,interpolate(a,b,.5))<1e-8);
 assert.equal(mid.altitudeFt,(a.altitudeFt+b.altitudeFt)/2);
 assert.equal(mid.groundSpeedKt,(a.groundSpeedKt+b.groundSpeedKt)/2);
 assert.equal(end.lat,b.lat);assert.equal(end.lng,b.lng);
 assert.equal(s(b,cl,20000).lat,b.lat);
 assert.deepEqual(s({...b,label:"new"},cl,7500).label,"new");
 const restart=s(c,cl,10000);assert.equal(restart.lat,b.lat);
 assert.ok(distance(s(c,cl,12500),b)>0);
});
test("new confirmed checkpoint during animation preserves currently rendered pose and shared camera sample",()=>{
 const [a,b,c]=checkpoints(),s=createAirMotionSampler(),cl={...clock,airSampler:s};
 s.retain([a],cl,0);s.retain([b],cl,5000);
 const current=s(b,cl,7500);s.retain([c],cl,7500);
 const next=animatedAircraft(c,cl,7500);
 assert.equal(next.lat,current.lat);assert.equal(next.lng,current.lng);assert.equal(next.heading,current.heading);
 assert.deepEqual(s(c,cl,8000),animatedAircraft(c,cl,8000));
 assert.equal(s(c,cl,15000).lng,c.lng);
});
test("shortest heading across north and geographic interpolation across the date line",()=>{
 const s=createAirMotionSampler(),a=marker({lat:30,lng:179.999,heading:359,groundSpeedKt:450,airborne:true},at),b=marker({lat:30,lng:-179.999,heading:1,groundSpeedKt:450,airborne:true},at+5000);
 s(a,clock,0);s(b,clock,5000);const mid=s(b,clock,7500);
 assert.ok(Math.abs(mid.lng)>179.99);assert.equal(mid.heading,0);
});
test("pause, rewind, new flight, long catch-up and impossible motion reset to authoritative pose",()=>{
 const [a,b,c]=checkpoints();
 for(const [next,cl] of [[b,{...clock,airRunning:false}],[b,{...clock,epoch:"b"}],[{...b,airMotion:{...b.airMotion,key:"new"}},clock],[{...b,airMotion:{...b.airMotion,at:at+3600000}},clock],[{...b,lat:0,lng:0},clock]]){
  const s=createAirMotionSampler();s(a,clock,0);assert.equal(s(next,cl,5000),next);
 }
 const s=createAirMotionSampler();s(a,clock,0);s(b,clock,5000);assert.equal(s(a,clock,6000),a);
 s(b,clock,7000);s.retain([{...b,airborne:false,airMotion:undefined}],clock,8000);assert.equal(s(c,clock,8000),c);
 s.retain([],clock,9000);assert.equal(s(c,clock,9000),c);
});
