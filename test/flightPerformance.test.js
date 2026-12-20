import test from "node:test";import assert from "node:assert/strict";
import {casToTas,tasToCas,cruisePredictions,performancePosition,selectPerformanceRunways,performanceProfile,targetTas,planAtLevel,validateMotionProfile,PERFORMANCE_VERSION} from "../src/flightPerformance.js";
import {distance,offset} from "../src/runwayPlanning.js";
import {startDispatch,advanceDispatch,validateDispatch,positionOnFlight} from "../src/dispatcher.js";
const a={id:1,ident:"EDDF",icao:"EDDF",iata:"FRA",name:"Frankfurt",lat:50.033,lng:8.57,elevationFt:364,zone:"UTC"},b={id:2,ident:"EDDS",icao:"EDDS",iata:"STR",name:"Stuttgart",lat:48.69,lng:9.22,elevationFt:1276,zone:"UTC"},v={...b,id:3,lat:48.11,lng:16.57};
const now=Date.UTC(2026,11,4,10);
test("ISA CAS/TAS conversion and high altitude IAS increase",()=>{const t=casToTas(285,12000);assert.ok(t>330&&t<355);assert.ok(Math.abs(tasToCas(t,12000)-285)<.001);const p=performanceProfile("a321-200");assert.ok(targetTas(p,"Climb",12000)>targetTas(p,"Climb",9000));});
test("multiple levels evaluated, longer route allows higher cruise",()=>{const short=cruisePredictions(a,b,"a321-200"),long=cruisePredictions(a,v,"a321-200");assert.ok(short.length);assert.ok(long.length>=2);assert.ok(long[0].cruiseFt>short[0].cruiseFt);assert.ok(short[0].durationMs<long[0].durationMs);assert.ok(short.every(p=>p.cruiseFt<=20000));});
test("dispatcher speed based duration is independent of scheduled block time and persists",()=>{const fleet=[{id:1,modelId:"a321-200",location:a,acquiredAt:now,registration:"D-TEST"}],route={id:1,origin:a,destination:b,flightNumber:"100",departure:"10:00",days:[0,1,2,3,4,5,6],modelIds:["a321-200"],blockMinutes:60,enabled:true,motionMode:"performance",timeBasis:"utc"},p={fleet,routes:[route]},d=advanceDispatch(p,startDispatch(p,now),now),f=d.flights[0],other={...p,routes:[{...route,blockMinutes:120}]},g=advanceDispatch(other,startDispatch(other,now),now).flights[0];assert.ok(f.motionProfile);assert.equal(f.arrival,g.arrival);assert.notEqual(f.scheduledArrival,g.scheduledArrival);assert.ok(f.arrival<f.scheduledArrival);assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(d)),fleet),d);const pos=positionOnFlight(f,now+300000);assert.ok(pos.groundSpeedKt>200);assert.ok(pos.altitudeFt>364);assert.ok(distance(positionOnFlight(f,f.arrival),b)<.00001);});
test("runway path includes takeoff, downwind, base and final with fixed speeds",()=>{const row=(x)=>({le:"09",he:"27",lePoint:x,hePoint:offset(x,90,2),lengthFt:12152,surface:"CON"}),rp=selectPerformanceRunways(a,v,{runways:{1:[row(a)],3:[row(v)]}}),p=cruisePredictions(a,v,"a321-200",rp)[0],f={origin:a,destination:v,departure:now,arrival:now+p.durationMs,runwayPlan:rp,motionProfile:{version:PERFORMANCE_VERSION,modelId:"a321-200",cruiseFt:p.cruiseFt}};const phases=new Set(p.segments.map(x=>x.phase));for(const phase of ["Takeoff","Climb","Cruise","Descent","Downwind","Base","Final","Landing"])assert.ok(phases.has(phase),phase);assert.equal(performancePosition(f,now).groundSpeedKt,0);assert.ok(performancePosition(f,now+60000).airborne);assert.ok(distance(performancePosition(f,f.arrival),p.segments.at(-1).b)<.00001);});

test("app environment defaults older Airbus routes to performance, preserves explicit legacy and existing flights",()=>{
 const fleet=[{id:1,modelId:"a321-200",location:a,acquiredAt:now,registration:"D-TEST"}],route={id:1,origin:a,destination:v,flightNumber:"102",departure:"10:00",days:[0,1,2,3,4,5,6],modelIds:["a321-200"],blockMinutes:90,enabled:true,timeBasis:"utc"};
 const p={fleet,routes:[route]},env={speedBasedDefault:true,wall:now},start=startDispatch(p,now);
 const next=advanceDispatch(p,start,now,env),f=next.flights[0];assert.ok(f.motionProfile);assert.equal(positionOnFlight(f,now+300000).motionSource,"performance");
 const old=advanceDispatch(p,start,now),legacy=advanceDispatch(p,old,now+60000,env);assert.equal(legacy.flights[0].motionProfile,undefined);assert.equal(positionOnFlight(legacy.flights[0],now+60000).motionSource,"legacy");
 const explicit={...p,routes:[{...route,motionMode:"legacy"}]};assert.equal(advanceDispatch(explicit,start,now,env).flights[0].motionProfile,undefined);
 const plan=cruisePredictions(a,v,"a321-200")[0];const climb=plan.segments.find(s=>s.phase==="Climb"&&s.h0>=10000&&s.h0<=12000);assert.ok(climb&&climb.gs>=280);
});

test("v2 approach decelerates through downwind, base and simulated ILS with continuous kinematics",()=>{
 const row=x=>({le:"09",he:"27",lePoint:x,hePoint:offset(x,90,2),lengthFt:12152,surface:"CON"}),rp=selectPerformanceRunways(a,v,{runways:{1:[row(a)],3:[row(v)]}}),p=planAtLevel(a,v,"a321-200",rp,cruisePredictions(a,v,"a321-200",rp)[0].cruiseFt,2),f={origin:a,destination:v,departure:now,arrival:now+p.durationMs,runwayPlan:rp,motionProfile:{version:2,modelId:"a321-200",cruiseFt:p.cruiseFt}};
 const dw=p.segments.filter(s=>s.phase==="Downwind"),base=p.segments.filter(s=>s.phase==="Base"),final=p.segments.filter(s=>s.phase==="Final"),land=p.segments.find(s=>s.phase==="Landing");
 const close=(x,y)=>assert.ok(Math.abs(x-y)<.00001,`${x} != ${y}`);
 close(tasToCas(dw[0].v0,dw[0].h0),230);close(tasToCas(dw.at(-1).v1,dw.at(-1).h1),220);
 close(tasToCas(base.at(-1).v1,base.at(-1).h1),200);
 const capture=final.find(s=>s.stage==="ILS simulated"),stable=final.find(s=>s.stage==="Stabilized final");
 close(tasToCas(capture.v0,capture.h0),180);close(tasToCas(stable.v0,stable.h0),145);close(distance(capture.a,rp.arrival.threshold),8);close(distance(stable.a,rp.arrival.threshold),3);
 for(const [i,s] of [...dw,...base,...final].entries()){close(distance(s.a,s.b)*3600/s.seconds,(s.v0+s.v1)/2);const pos=performancePosition(f,now+(s.start+s.seconds*.5)*1000),next=performancePosition(f,now+(s.start+s.seconds*.5)*1000+100);assert.ok(Math.abs(distance(pos,next)*36000-pos.groundSpeedKt)<.1);if(i>0){const prev=[...dw,...base,...final][i-1];close(prev.v1,s.v0);close(distance(prev.b,s.a),0);}}
 close(final.at(-1).v1,land.v0);assert.deepEqual(validateMotionProfile(f.motionProfile,f),f.motionProfile);
 const legacy=planAtLevel(a,v,"a321-200",rp,p.cruiseFt,1),old={...f,arrival:now+legacy.durationMs,motionProfile:{...f.motionProfile,version:1}};assert.deepEqual(validateMotionProfile(old.motionProfile,old),old.motionProfile);assert.equal(legacy.segments.filter(s=>s.phase==="Final").length,1);assert.ok(performancePosition(old,now+legacy.segments.find(s=>s.phase==="Final").start*1000+100).groundSpeedKt>0);
});

test("v3 continuous climb and airborne turns on the main-map dispatcher",()=>{
 const row=x=>({le:"09",he:"27",lePoint:x,hePoint:offset(x,90,2),lengthFt:12152,surface:"CON"});
 const rp=selectPerformanceRunways(a,v,{runways:{1:[row(a)],3:[row(v)]}});
 for(const modelId of ["a321-200","crj-900","a350-900"]){
  const best=cruisePredictions(a,v,modelId,rp)[0];assert.ok(best);
  const p=planAtLevel(a,v,modelId,rp,best.cruiseFt,3);assert.ok(p);
  const f={origin:a,destination:v,departure:now,arrival:now+p.durationMs,runwayPlan:rp,motionProfile:{version:3,modelId,cruiseFt:p.cruiseFt}};
  assert.deepEqual(validateMotionProfile(f.motionProfile,f),f.motionProfile);
  for(let i=1;i<p.segments.length;i++){
   const prev=p.segments[i-1],s=p.segments[i];
   assert.ok(Math.abs(prev.v1-s.v0)<1e-7,"speed discontinuity "+prev.phase+"/"+s.phase+" "+modelId);
   if(s.phase==="Climb"){
    const left=positionOnFlight(f,now+s.start*1000-1),right=positionOnFlight(f,now+s.start*1000+1);
    assert.ok(Math.abs(left.groundSpeedKt-right.groundSpeedKt)<.02);
   }
  }
  const climb=p.segments.filter(s=>s.phase==="Climb");assert.ok(climb.some(s=>s.v1>s.v0+1));
  const track=climb[0].path;assert.ok(track.rounded&&track.nodes.length>20);
  let turning=0;
  for(let i=1;i<track.headings.length;i++){const d=Math.abs(((track.headings[i]-track.headings[i-1]+540)%360)-180);assert.ok(d<25,"heading jump "+d);if(d>.1)turning++;}
  assert.ok(turning>10);
  const final=p.segments.find(s=>s.stage==="Stabilized final");assert.ok(Math.abs(distance(final.a,rp.arrival.threshold)-3)<.001);
  for(const version of [1,2]){
   const old=planAtLevel(a,v,modelId,rp,p.cruiseFt,version),oldFlight={...f,arrival:now+old.durationMs,motionProfile:{...f.motionProfile,version}};
   assert.deepEqual(validateMotionProfile(oldFlight.motionProfile,oldFlight),oldFlight.motionProfile);
  }
 }
});

import {animatedAircraftAt} from "../src/aircraftMotion.js";
import {roundedAirTrackV4,airTrackPosition} from "../src/airborneTrack.js";
test("v4 initial climb holds IAS until 1500ft AGL and map samples a visible physical turn",()=>{
 const origin={...a,elevationFt:1487},dest={...b,lat:48.69,lng:9.22};
 // Force an eastbound departure to a southwest destination.
 const dep={ident:"08R",heading:80,threshold:origin,opposite:offset(origin,80,2)};
 const arr={ident:"25",heading:250,threshold:dest,opposite:offset(dest,250,1.8)};
 const rp={departure:dep,arrival:arr,departureLocked:true,arrivalLocked:true};
 for(const modelId of ["a321-200","crj-900","a350-900"]){
  const p=cruisePredictions(origin,dest,modelId,rp)[0];assert.ok(p,modelId);
  const flight={origin,destination:dest,departure:now,arrival:now+p.durationMs,runwayPlan:rp,motionProfile:{version:4,modelId,cruiseFt:p.cruiseFt}};
  assert.deepEqual(validateMotionProfile(flight.motionProfile,flight),flight.motionProfile);
  const climb=p.segments.filter(s=>s.phase==="Climb"),initial=climb[0],ias=tasToCas(initial.v0,initial.h0);
  const end=climb.find(s=>Math.abs(s.h1-origin.elevationFt-1500)<1e-7);assert.ok(end);
  for(const s of climb.filter(s=>s.h1<=origin.elevationFt+1500+1e-7)){
   assert.ok(Math.abs(tasToCas(s.v0,s.h0)-ias)<1e-6);
   assert.ok(Math.abs(tasToCas(s.v1,s.h1)-ias)<1e-6);
   const sample=animatedAircraftAt({motionFlight:flight},now+(s.start+s.seconds*.5)*1000);
   assert.ok(Math.abs(sample.indicatedSpeedKt-ias)<.03);
  }
  assert.ok(climb.some(s=>s.h0>=origin.elevationFt+1500&&tasToCas(s.v1,s.h1)>ias+10));
  let prev=null,turnSeconds=0,headingTotal=0;
  for(let t=Math.ceil(initial.start);t<Math.min(p.durationMs/1000,initial.start+500);t++){
   const x=animatedAircraftAt({motionFlight:flight},now+t*1000);
   if(prev&&prev.phase==="Climb"&&x.phase==="Climb"){
    const d=Math.abs(((x.heading-prev.heading+540)%360)-180);
    assert.ok(d<12,"instant heading step "+d+" "+modelId);
    if(d>.15){turnSeconds++;headingTotal+=d;assert.ok(distance(prev,x)>.001);}
   }
   prev=x;
  }
  assert.ok(turnSeconds>=12,"visible turn duration "+turnSeconds+" "+modelId);
  assert.ok(headingTotal>35,"actual heading change "+headingTotal);
  const old=planAtLevel(origin,dest,modelId,rp,p.cruiseFt,3);
  if(old){const legacy={...flight,arrival:now+old.durationMs,motionProfile:{...flight.motionProfile,version:3}};assert.deepEqual(validateMotionProfile(legacy.motionProfile,legacy),legacy.motionProfile);}
 }
});
test("v4 reciprocal and ordinary airborne curves have continuous sampled headings",()=>{
 const start={lat:48.35,lng:11.78},vertex=offset(start,90,8);
 for(const direction of [0,270,265]){
  const end=offset(vertex,direction,25),track=roundedAirTrackV4([start,vertex,end],"a320neo");
  assert.ok(track.marks[1]>0&&track.marks[1]<track.total);
  let prev=airTrackPosition(track,0),change=0;
  for(let nm=.015;nm<track.total;nm+=.015){
   const p=airTrackPosition(track,nm),d=Math.abs(((p.heading-prev.heading+540)%360)-180);
   assert.ok(d<20,"discontinuous reciprocal heading "+d);change+=d;prev=p;
  }
  assert.ok(change>45);
 }
});

import {BOEING_LEGACY_IDS,BOEING_LEGACY_PERFORMANCE_PROFILES} from "../src/boeingProfiles.js";
import {versionedPerformanceSource} from "../src/flightPerformance.js";
test("legacy Boeing performance versions remain pinned and new plans have a distinct version",()=>{assert.equal(PERFORMANCE_VERSION,7);for(const id of BOEING_LEGACY_IDS){for(const version of [1,2,3,4,5,6])assert.equal(versionedPerformanceSource(id,version),BOEING_LEGACY_PERFORMANCE_PROFILES[id]);for(const version of [5,6]){const p=planAtLevel(a,v,id,null,20000,version);if(!p)continue;const f={origin:a,destination:v,departure:now,arrival:now+p.durationMs,runwayPlan:null,motionProfile:{version,modelId:id,cruiseFt:20000}};assert.deepEqual(validateMotionProfile(JSON.parse(JSON.stringify(f.motionProfile)),f),f.motionProfile);assert.deepEqual(performancePosition(JSON.parse(JSON.stringify(f)),now+120000),performancePosition(f,now+120000));}}});
