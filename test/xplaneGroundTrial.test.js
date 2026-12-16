import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildXpGroundTrial,xpTrialMarker} from "../src/xplaneGroundTrial.js";
import {parseAirport,previewMMMX} from "../src/xplanePreview.js";

const point=(x,y)=>[-99.072+x/105000,19.436+y/111320];
const pavement=[{geometry:{coordinates:[[point(-100,-100),point(400,-100),point(400,200),point(-100,200),point(-100,-100)]]}}];
const source=()=>({nodes:[{id:1,coordinates:point(0,40)},{id:2,coordinates:point(180,40)}],edges:[{from:1,to:2,kind:"taxiway",maxCode:"C",name:"Test A",oneway:false,zones:[]}],stands:[{name:"Test stand",maxCode:"C",coordinates:point(0,0),headingTrue:180}],pavement:[{kind:"marking",vertices:[{coordinates:point(0,0),code:111,attributes:["1"]},{coordinates:point(0,40),code:115,attributes:[]}]}]});
test("continuous source marking can produce a non-operational stand candidate",()=>{const t=buildXpGroundTrial(source(),pavement,[]);assert.equal(t.candidates.length,1);assert.equal(t.candidates[0].operational,false);assert.equal(t.unresolved,0);assert.ok(t.trial);});
test("reject gaps, road markings, one-way and runway edges from isolated trial",()=>{for(const modify of [a=>a.pavement[0].vertices[1].coordinates=point(0,35),a=>a.pavement[0].vertices[0].attributes=["24"],a=>a.edges[0].oneway=true,a=>a.edges[0].kind="runway",a=>a.edges[0].zones=[{kind:"departure"}]]){const a=source();modify(a);assert.equal(buildXpGroundTrial(a,pavement,[]).candidates.length,0);}});
test("published MMMX source produces a graph-only path without inventing stand links",()=>{const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);const p=previewMMMX(a,42);assert.equal(p.groundTrial.unresolved+p.groundTrial.candidates.length,205);assert.equal(p.groundTrial.candidates.length,2);assert.ok(p.groundTrial.candidates.every(c=>c.operational===false));assert.deepEqual(p.groundTrial.candidates.map(c=>c.name),["South Hangers AMX","Remote East EB"]);const route=p.groundTrial.trial;assert.equal(route.operational,false);assert.ok(route.lengthM>100);const start=xpTrialMarker(route,0),next=xpTrialMarker(route,5),end=xpTrialMarker(route,100000);assert.equal(start.ghost,true);assert.notDeepEqual([start.lng,start.lat],[next.lng,next.lat]);assert.equal(end.done,true);assert.equal(end.groundSpeedKt,0);assert.ok(a.edges.every(e=>e.kind==="taxiway"||e.kind==="runway"));});

test("inferred A320 reverse-ray hypotheses from published MMMX are isolated and repeatable",async()=>{const {xpPushbackMarker}=await import("../src/xplanePushbackTrial.js");const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);const before=JSON.stringify(a);const p=previewMMMX(a,42);assert.equal(JSON.stringify(a),before);assert.equal(p.pushbackTrials.length,56);assert.ok(p.pushbackTrials.every(c=>c.operational===false&&c.code==="C"&&c.lengthM>=20&&c.lengthM<=130));const gate=p.pushbackTrials.find(c=>c.name==="T1 Gate 26");assert.equal(gate.lengthM,122);assert.equal(gate.sourceCode,"C");const start=xpPushbackMarker(gate,0),mid=xpPushbackMarker(gate,20),end=xpPushbackMarker(gate,10000);assert.equal(start.heading,gate.heading);assert.equal(mid.heading,start.heading);assert.notDeepEqual([start.lng,start.lat],[mid.lng,mid.lat]);assert.deepEqual([end.lng,end.lat],gate.path[1]);assert.equal(end.done,true);assert.equal(end.groundSpeedKt,0);assert.equal(p.groundTrial.candidates.length,2);assert.ok(p.groundTrial.candidates.every(c=>c.operational===false));assert.deepEqual(p.groundTrial.candidates.map(c=>c.name),["South Hangers AMX","Remote East EB"]);});

test("MMMX rounded reverse paths and coupled TLD marker stay isolated",async()=>{
 const {xpAlignedPushbackMarker}=await import("../src/xplanePushbackTrial.js");
 const {groundVehicleMarker}=await import("../src/groundVehicleMap.js");
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),p=previewMMMX(a,42);
 assert.equal(p.pushbackTrials.filter(c=>c.aligned).length,53);
 const c=p.pushbackTrials.find(c=>c.name==="T1 Gate 5"),g=p.pushbackTrials.find(c=>c.name==="T1 Gate 26");
 assert.ok(c.aligned);assert.equal(g.aligned,null);
 for(const candidate of [c,g]){
  const start=xpAlignedPushbackMarker(candidate,0),coupled=xpAlignedPushbackMarker(candidate,12),mid=xpAlignedPushbackMarker(candidate,25);
  assert.equal(start.phase,"Coupling tug");assert.equal(start.towEngagement,0);assert.equal(coupled.phase,"Pushback");assert.equal(coupled.towEngagement,1);
  assert.equal(groundVehicleMarker(coupled).vehicleId,"tld_tpx_100_e");assert.equal(groundVehicleMarker(coupled).aircraftId,coupled.id);
  assert.notDeepEqual([start.lng,start.lat],[mid.lng,mid.lat]);
  const duration=(candidate.aligned?.length??candidate.lengthM)/1.5;
  assert.equal(xpAlignedPushbackMarker(candidate,12+duration+6).phase,"Disconnecting tug");
  const end=xpAlignedPushbackMarker(candidate,12+duration+13);
  assert.equal(end.done,true);assert.equal(end.groundSpeedKt,0);assert.equal(groundVehicleMarker(end),null);
  if(candidate.aligned){assert.ok(Math.abs((end.heading-candidate.aligned.taxiHeading+540)%360-180)<1e-6);assert.ok(candidate.aligned.samples.every((x,i,arr)=>!i||x.s>arr[i-1].s));}
  else assert.equal(end.heading,g.heading);
 }
});

test("MMMX ghost departure continues from completed pushback without a pose jump",async()=>{
 const {xpDepartureMarker}=await import("../src/xplaneTaxiOutTrial.js");
 const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);
 const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),before=JSON.stringify(a),p=previewMMMX(a,42);
 assert.equal(JSON.stringify(a),before);
 assert.equal(p.pushbackTrials.filter(c=>c.taxiOut).length,52);
 const c=p.pushbackTrials.find(c=>c.name==="T1 Gate 5"),g=p.pushbackTrials.find(c=>c.name==="T1 Gate 26");
 assert.ok(c.taxiOut);assert.equal(g.taxiOut,null);
 for(const candidate of p.pushbackTrials.filter(c=>c.taxiOut)){
  const start=24+candidate.aligned.length/1.5,before=xpDepartureMarker(candidate,start-0.001),after=xpDepartureMarker(candidate,start+0.001);
  assert.equal(after.phase,"Taxi-out");assert.equal(after.groundTowActive,false);
  assert.ok(Math.hypot((before.lng-after.lng)*105000,(before.lat-after.lat)*111320)<0.01);
  assert.ok(Math.abs((after.heading-before.heading+540)%360-180)<0.01);
  assert.ok(after.groundSpeedKt<0.01);
  assert.ok(candidate.taxiOut.samples.every((x,i,arr)=>!i||x.s>arr[i-1].s));
  const moving=xpDepartureMarker(candidate,start+5),end=xpDepartureMarker(candidate,100000);
  assert.ok(moving.groundSpeedKt>0);assert.equal(end.done,true);assert.equal(end.groundSpeedKt,0);
  assert.deepEqual([end.lng,end.lat],candidate.taxiOut.samples.at(-1).coordinates);
  assert.equal(candidate.taxiOut.operational,false);
 }
 assert.equal(xpDepartureMarker(g,100000).done,true);
});

test("T2 Gate 62 faces northwest after pushback and has forward taxi continuation",()=>{const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200),g=previewMMMX(a,42).pushbackTrials.find(c=>c.name==="T2 Gate 62");assert.ok(Math.abs(g.aligned.taxiHeading-310.12)<1);assert.ok(g.taxiOut.length>500);});

test("southern T2 candidates never align toward the dead end",()=>{const raw=readFileSync(new URL("../public/xplane-preview/MMMX.dat",import.meta.url),"utf8").split(/\r?\n/);const a=parseAirport(raw.slice(raw.findIndex(s=>/^1\s/.test(s)),raw.findIndex(s=>/^99\s*$/.test(s))),1200);const p=previewMMMX(a,42);for(const c of p.pushbackTrials.filter(c=>/^T2 (Gate|Spot) (6[2-9]|7[0-9]|8[01])$/.test(c.name))){if(c.aligned){assert.ok(c.aligned.taxiHeading>=270&&c.aligned.taxiHeading<=360);assert.ok(c.taxiOut);}}for(const name of ["T2 Gate 63","T2 Gate 69"])assert.equal(p.pushbackTrials.find(c=>c.name===name).aligned,null);});
