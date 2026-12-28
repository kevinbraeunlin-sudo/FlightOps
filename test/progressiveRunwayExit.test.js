import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance} from "../src/runwayPlanning.js";
import {buildSmoothGroundPlan} from "../src/smoothGroundMotion.js";
import {runwayBarriers,liveShape} from "../src/liveAircraftGround.js";
import {planProgressiveExit,exitPose,lineUpBehindExit} from "../src/progressiveRunwayExit.js";
import {arrivalWindow} from "../src/progressiveArrivalWindow.js";
import {landingOwners} from "../src/progressiveLanding.js";
import {towerCanLineUp,towerTakeoffWait} from "../src/progressiveTower.js";
const o={id:1,lat:48.69,lng:9.22,elevationFt:1000},p=(h,m,from=o)=>offset(from,h,m/1852);
const node=p(90,2200),out=p(135,350,node),end=p(90,3300);
const data={features:[{id:1,kind:"runway",ref:"09/27",nodeIds:[1,2,3],geometry:[{lat:o.lat,lon:o.lng},{lat:node.lat,lon:node.lng},{lat:end.lat,lon:end.lng}]}],graph:{nodes:{1:{lat:o.lat,lon:o.lng},2:{lat:node.lat,lon:node.lng},3:{lat:end.lat,lon:end.lng},4:{lat:out.lat,lon:out.lng}},edges:[{from:2,to:4,kind:"taxiway",lengthM:350,oneway:"yes"}]}};
const barriers=runwayBarriers(data,o),pose={...p(90,350),heading:90,groundSpeedKt:145,altitudeFt:1000,aglFt:0,airborne:false};
const plan={airportId:1,key:"09/27",ident:"09",heading:90,threshold:o,opposite:end,lengthM:3300,fieldFt:1000,shapes:barriers.map(b=>b.shape),fullShapes:barriers.map(b=>b.shape)};
const landing={modelId:"a320neo",plan,stage:"Landing roll",touchdownAt:0,lastAt:0};
test("mapped forward exit continuously brakes, turns and reaches a stop fully outside the runway",()=>{
 const e=planProgressiveExit(data,o,barriers,landing,pose,[],[],1);assert.ok(e);assert.equal(e.node,2);assert.ok(e.entrySpeedKt<=(e.highSpeed?35:30)+1e-6&&e.entrySpeedKt>=15);assert.ok(e.highSpeed||e.entrySpeedKt<=30+1e-6);
 let prev=pose;for(let t=1000;t<=Math.ceil(e.durationMs/1000)*1000;t+=1000){const next=exitPose(e,t,1000);assert.ok(distance(prev,next)*1852<80);prev=next;}
 assert.ok(distance(prev,out)*1852<.1);assert.ok(prev.groundSpeedKt<.05);
 const blocked=planProgressiveExit(data,o,barriers,landing,pose,[{id:2,modelId:"a320neo",pose:{...out,heading:135}}],[],1);assert.equal(blocked,null);
 assert.equal(planProgressiveExit({...data,graph:{...data.graph,edges:[{...data.graph.edges[0],oneway:"-1"}]}},o,barriers,landing,pose),null);
});
test("line-up allowed behind actual rollout, not ahead, not takeoff, and not without verified exit",()=>{
 const e=planProgressiveExit(data,o,barriers,landing,pose,[],[],1);assert.ok(e);
 const current=exitPose(e,20000,1000),l={...landing,exit:e,lastAt:20000},state={records:{x:{aircraftId:1,groundPreview:{landing:l,pose:current}}}};
 const [owner]=landingOwners(state,1,o),shape=liveShape({...p(90,100),heading:90},"a320neo",o),departure={key:plan.key,ident:"09",heading:90,start:p(90,100),shapes:[shape],lineShapes:[shape],readyShapes:[shape]};
 assert.ok(lineUpBehindExit(departure,owner));assert.equal(towerCanLineUp(departure,[owner],[],2,o,[1]),true);assert.equal(towerTakeoffWait(departure,[owner],[],2,o,20000,0),"Preceding runway traffic");
 assert.equal(towerCanLineUp(departure,[owner],[],2,o),false);
 const ahead=liveShape({...p(90,2400),heading:90},"a320neo",o);assert.equal(lineUpBehindExit({...departure,lineShapes:[ahead],readyShapes:[ahead]},owner),false);
});
test("near arrival denies a conditional departure window; distant arrival permits it",()=>{
 const mk=nm=>({tails:[{id:4,phase:"Airborne",flightKey:"a"}],records:{a:{destinationId:1,groundPreview:{pose:{...offset(o,270,nm),groundSpeedKt:200},approach:{stage:"Final",runway:{ident:"09",threshold:o}}}}}});
 assert.equal(arrivalWindow(mk(12),o,plan,2,0,90000,barriers).allowed,false);
 assert.equal(arrivalWindow(mk(40),o,plan,2,0,90000,barriers).allowed,true);
});

import {beginLanding,landingPlan} from "../src/progressiveLanding.js";
import {advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
import {casToTas} from "../src/flightPerformance.js";
test("live landing chooses local exit at actual ON, vacates only outside protected pavement and replays",()=>{
 const initial={...offset(o,270,7.5),heading:90,groundSpeedKt:casToTas(180,3500),altitudeFt:3500,aglFt:2500,airborne:true};
 const runway={ident:"09",threshold:o,opposite:end,heading:90,lengthFt:3300/.3048};
 const h={status:"Awaiting Tower landing",at:0,flightKey:"1:0",routeId:1,modelId:"a320neo",actualOff:-1000,pose:initial,destinationId:1,runway,fieldFt:1000};
 const lp=landingPlan(h,h.modelId,o,barriers);assert.ok(lp);
 const l=beginLanding(h,lp,0),key="1:0";
 const state={version:1,cursor:0,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId:h.modelId,airportId:null,phase:"Airborne",phaseAt:0,flightKey:key}],records:{[key]:{aircraftId:1,routeId:1,originId:9,destinationId:1,actual:{OUT:-2000,OFF:-1000},groundPreview:{live:true,stage:"Tower final",pose:initial,approach:{stage:"Complete"},landingHandoff:h,landing:l}}}};
 const ctx={profile:{homebase:o,routes:[{id:1,origin:{id:9,lat:48,lng:8},destination:o}]},data,environmentAt:at=>({wall:at,runways:{},winds:{}})};
 const done=advanceLiveProgressiveDay(state,800000,ctx),g=done.records[key].groundPreview;
 assert.ok(g.landing.exit,g.landing.exitReason);assert.equal(g.landing.stage,"Vacated");assert.equal(done.tails[0].phase,"Taxi-in");assert.ok(g.landing.vacatedAt>done.records[key].actual.ON);assert.ok(g.landing.releaseAt>=g.landing.vacatedAt);assert.ok(g.landing.rolloutDecision);assert.equal(done.records[key].actual.IN,undefined);assert.equal(landingOwners(done,1,o).length,0);assert.ok(distance(g.pose,out)*1852<.1);
 const mid=advanceLiveProgressiveDay(state,Math.floor((done.records[key].actual.ON+20000)/1000)*1000,ctx);
 assert.equal(landingOwners(mid,1,o).length,1);assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),800000,ctx),done);
});

import {chooseRollout,rolloutTraffic} from "../src/progressiveRolloutControl.js";
test("Tower chooses gate-aligned later exit only without pressure; urgent traffic uses earliest full-clear",()=>{
 const a={node:1,rolloutM:900,clearMs:40000,durationMs:60000},b={node:2,rolloutM:1500,clearMs:70000,durationMs:85000};
 const free={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]},gate={id:"A26",label:"A26"},dist=e=>e.node===1?950:200;
 const long=chooseRollout([a,b],free,0,gate,dist);assert.equal(long.decision.mode,"Long Rollout Permitted");assert.equal(long.exit.node,2);
 const urgent=chooseRollout([b,a],{...free,nextArrivalAt:90000,nextArrivalId:4},0,gate,dist);assert.equal(urgent.exit.node,1);assert.equal(urgent.decision.mode,"Expedite Vacate");
 assert.equal(chooseRollout([a,b],{...free,waitingDepartures:[3]},0,gate,dist).exit.node,1);
 assert.equal(chooseRollout([a,b],free,0,null).decision.mode,"Normal Rollout");
 assert.equal(chooseRollout([a,b],free,0,gate,()=>null).exit.node,1);
 assert.equal(chooseRollout([],free,0,gate,dist),null);
 assert.deepEqual(chooseRollout([b,a],free,0,gate,dist),long);
});
test("waiting departure on same physical runway and pending Tower final count as pressure",()=>{
 const state={tails:[{id:2,airportId:1,phase:"Holding point",flightKey:"b"},{id:4,airportId:null,phase:"Airborne",flightKey:"a"}],records:{b:{groundPreview:{taxi:{runwayEnd:"27"}}},a:{destinationId:1,groundPreview:{approach:{stage:"Complete",runway:{ident:"09",threshold:o}},pose:{...offset(o,270,7),groundSpeedKt:180}}}}};
 const q=rolloutTraffic(state,o,plan,1,1000,barriers);assert.deepEqual(q.waitingDepartures,[2]);assert.equal(q.nextArrivalAt,1000);assert.equal(q.nextArrivalId,4);
});

import {landingBrakeProfile} from "../src/progressiveLandingBrake.js";
import {progressiveExitCandidates} from "../src/progressiveRunwayExit.js";
test("mapped exit reachability changes with braking condition without altering geometry",()=>{
 const dry={...landing,plan:{...plan,braking:landingBrakeProfile("a320neo","Dry")}};
 const snow={...landing,plan:{...plan,braking:landingBrakeProfile("a320neo","Snow")}};
 const faster={...pose,groundSpeedKt:155};
 const a=progressiveExitCandidates(data,o,barriers,dry,faster,[],[],1,"Expedite"),b=progressiveExitCandidates(data,o,barriers,snow,faster,[],[],1,"Expedite");
 assert.ok(a.length);assert.equal(b.length,0);
 assert.equal(a[0].brake.profile.condition,"Dry");assert.ok(a[0].brake.peakDecel<=dry.plan.braking.max);
});
test("forced expedite must not choose a long gate-aligned exit when normal braking is unavailable",()=>{
 const a={node:1,rolloutM:900,clearMs:40000,durationMs:60000},b={node:2,rolloutM:1500,clearMs:70000,durationMs:85000};
 const q=chooseRollout([a,b],{nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]},0,{id:"A26"},e=>e.node===1?950:200,true);
 assert.equal(q.exit.node,1);assert.equal(q.decision.mode,"Expedite Vacate");
});

test("stopped arrival can taxi from its actual position to a mapped forward exit, without a speed jump",()=>{
 const stopped={...p(90,2000),heading:90,groundSpeedKt:0,altitudeFt:1000,aglFt:0,airborne:false};
 const l={...landing,stage:"Awaiting runway exit",lastAt:1000,stoppedAt:1000};
 const e=planProgressiveExit(data,o,barriers,l,stopped,[],[],1);
 assert.ok(e);assert.equal(e.entrySpeedKt,0);assert.equal(e.brake.seconds,0);
 const start=exitPose(e,0,1000);assert.ok(distance(start,stopped)*1852<.01);assert.equal(start.groundSpeedKt,0);
 let prev=start;for(let t=1000;t<=Math.ceil(e.durationMs/1000)*1000;t+=1000){const next=exitPose(e,t,1000);assert.ok(distance(prev,next)*1852<20);prev=next;}
 assert.ok(distance(prev,out)*1852<.1);assert.equal(prev.groundSpeedKt,0);
 assert.equal(planProgressiveExit(data,o,barriers,l,stopped,[{id:2,modelId:"a320neo",pose:{...out,heading:135}}],[],1),null);
 assert.equal(planProgressiveExit(data,o,barriers,l,{...stopped,...p(90,2400)},[],[],1),null);
});
test("same-runway airborne final and a distant lined-up departure do not veto physical exit",()=>{
 const final={id:2,key:plan.key,ident:plan.ident,stage:"Landing final",shapes:plan.shapes,fullShapes:plan.shapes};
 const lined={id:3,key:plan.key,ident:plan.ident,stage:"Line-up ready",shapes:[liveShape({...p(90,100),heading:90},"a320neo",o)],fullShapes:plan.shapes};
 assert.ok(planProgressiveExit(data,o,barriers,landing,pose,[],[final,lined],1));
 assert.equal(planProgressiveExit(data,o,barriers,landing,pose,[],[{...final,stage:"Runway crossing"}],1),null);
});
test("live mapped stopped arrival retries and reaches Taxi-in without an invented touchdown",()=>{
 const stopped={...p(90,2000),heading:90,groundSpeedKt:0,altitudeFt:1000,aglFt:0,airborne:false},key="1:0";
 const l={...landing,stage:"Awaiting runway exit",lastAt:0,stoppedAt:0,exitReason:"Previously no clear exit"};
 const state={version:1,cursor:0,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId:l.modelId,airportId:1,phase:"Landing",phaseAt:0,flightKey:key}],records:{[key]:{aircraftId:1,routeId:1,originId:9,destinationId:1,actual:{OUT:-2000,OFF:-1000,ON:0},groundPreview:{live:true,stage:l.stage,pose:stopped,approach:{stage:"Complete"},landing:l}}}};
 const ctx={profile:{homebase:o,routes:[{id:1,origin:{id:9,lat:48,lng:8},destination:o}]},data,earlyStandEnabled:false,taxiInEnabled:false,environmentAt:at=>({wall:at,runways:{},winds:{}})};
 const done=advanceLiveProgressiveDay(state,180000,ctx),g=done.records[key].groundPreview;
 assert.ok(g.landing.exit,g.landing.exitReason);assert.equal(g.landing.stage,"Vacated");assert.equal(done.tails[0].phase,"Taxi-in");assert.equal(done.records[key].actual.ON,0);assert.equal(landingOwners(done,1,o).length,0);
 const mid=advanceLiveProgressiveDay(state,10000,ctx);assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),180000,ctx),done);
});

import {exitPathProgress,exitGroundPath,exitRemainingShapes} from "../src/progressiveRunwayExit.js";
import {livePose,stepLiveGround,liveSweep} from "../src/liveAircraftGround.js";
test("verified exit progress transfers to common Ground solver without teleportation or full-path ownership",()=>{
 const e=planProgressiveExit(data,o,barriers,landing,pose,[],[],1);assert.ok(e);
 const at=e.clearMs;
 const q=exitPose(e,at,1000),path=exitGroundPath(e),s=exitPathProgress(e,at),v=q.groundSpeedKt*.514444;
 assert.ok(distance(livePose(path,s,v),q)*1852<.1);
 const l={...landing,stage:"Runway clear",exit:e,lastAt:at};
 const state={records:{x:{aircraftId:1,groundPreview:{landing:l,pose:q,motion:{kind:"exit ground",s,v,end:path.length}}}}};
 assert.equal(landingOwners(state,1,o).length,0);
 if(s<path.length-1e-6&&q.groundSpeedKt<=path.kin.straightKt){
  const [next]=stepLiveGround([{id:1,modelId:l.modelId,path,s,v,end:path.length,pose:q}],o);
  assert.ok(distance(next.pose,q)*1852<20);
 }
});

test("high-speed exit gets bounded priority, but urgent traffic can choose closer exit",()=>{
 const slow={node:1,clearMs:40000,durationMs:60000,rolloutM:900},rapid={node:2,clearMs:50000,durationMs:65000,rolloutM:1200,highSpeed:true,entrySpeedKt:33};
 const free={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]};
 assert.equal(chooseRollout([slow,rapid],free,0).exit.node,2);
 assert.equal(chooseRollout([slow,rapid],{...free,waitingDepartures:[3]},0).exit.node,2);
 assert.equal(chooseRollout([slow,rapid],{...free,nextArrivalAt:52000,waitingDepartures:[3]},0).exit.node,1);
});

test("Tower targets 30 kt on an acute mapped exit; ordinary exit remains capped and brakes safely",()=>{
 const fixture=(heading)=>{
  const q=p(heading,350,node);
  return {...data,graph:{...data.graph,nodes:{...data.graph.nodes,4:{lat:q.lat,lon:q.lng}}}};
 };
 const rapid=planProgressiveExit(fixture(120),o,barriers,landing,pose,[],[],1);
 assert.ok(rapid);assert.equal(rapid.highSpeed,true);
 assert.ok(rapid.entrySpeedKt>=29.9&&rapid.entrySpeedKt<=30+1e-6);
 // The underlying smooth solver still supports the historical explicit 35kt
 // input; Tower deliberately requests the owner-approved 30kt target.
 const smooth35=buildSmoothGroundPlan([p(90,1980),node,p(120,350,node)],35,landing.modelId,true,null,3,1,null,false,true,true);
 assert.ok(smooth35.entrySpeedKt>30&&smooth35.entrySpeedKt<=35+1e-6);
 const right=planProgressiveExit(fixture(180),o,barriers,landing,pose,[],[],1);
 assert.ok(right);assert.equal(right.highSpeed,false);assert.ok(right.entrySpeedKt<=30+1e-6);
 for(const e of [rapid,right]){
  assert.ok(e.brake.peakDecel<=e.brake.profile.max+1e-6);
  assert.ok(exitPose(e,e.durationMs,1000).groundSpeedKt<.05);
 }
});

test("first reachable rapid exit wins over right-angle and later faster-clear candidates unless arrival deadline conflicts",()=>{
 const right={node:1,rolloutM:800,clearMs:35000,durationMs:60000},first={node:2,rolloutM:1300,highSpeed:true,clearMs:80000,durationMs:95000},second={node:3,rolloutM:2000,highSpeed:true,clearMs:75000,durationMs:90000};
 const free={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]};
 assert.equal(chooseRollout([right,second,first],free,0).exit.node,2);
 assert.equal(chooseRollout([right,second],free,0).exit.node,3);
 assert.equal(chooseRollout([right,second,first],{...free,nextArrivalAt:60000},0).exit.node,1);
});
test("runway exit braking targets a geometry-limited lead and has no low-speed coast",()=>{
 const e=planProgressiveExit(data,o,barriers,landing,pose,[],[],1);
 assert.ok(e);assert.equal(e.brake.coastM,0);
 // The rapid exit can need all of its original lead to reach the lower
 // turn cap. A 90 degree geometry has sufficient spare lead to trim.
 assert.ok(distance(e.start,e.entry)*1852<=220.01);
 const right=p(180,350,node),fixture={...data,graph:{...data.graph,nodes:{...data.graph.nodes,4:{lat:right.lat,lon:right.lng}}}};
 const trimmed=planProgressiveExit(fixture,o,barriers,landing,pose,[],[],1);
 assert.ok(trimmed);assert.ok(distance(trimmed.start,trimmed.entry)*1852<220);assert.equal(trimmed.brake.coastM,0);
 const before=exitPose(e,Math.max(0,e.brake.seconds*1000-5000),1000);
 assert.ok(before.groundSpeedKt>e.entrySpeedKt+.01);
 assert.ok(distance(e.start,exitPose(e,e.brake.seconds*1000,1000))*1852<.1);
});

test("fixed exit reservation and shared Ground use identical stable curve bins",()=>{
 const e=planProgressiveExit(data,o,barriers,landing,pose,[],[],1);assert.ok(e);
 for(let at=Math.ceil(e.brake.seconds*1000);at<e.durationMs;at+=1000){
  const q=exitPose(e,at,1000),s=exitPathProgress(e,at);
  assert.deepEqual(exitRemainingShapes(e,q,at,o),liveSweep(e.path,s,e.path.length,o,true));
 }
});

test("densely sampled shallow runway exit can clear beyond seven mapped nodes",()=>{
 const chain=Array.from({length:12},(_,i)=>p(94+i*2,35,p(90,0,node)));
 // Build the gradual curve cumulatively from the actual runway node.
 let previous=node;for(let i=0;i<chain.length;i++){chain[i]=p(94+i*2,35,previous);previous=chain[i];}
 const ids=chain.map((_,i)=>10+i),nodes={...data.graph.nodes,...Object.fromEntries(chain.map((q,i)=>[ids[i],{lat:q.lat,lon:q.lng}]))};
 const edges=ids.map((to,i)=>({from:i?ids[i-1]:2,to,kind:"taxiway",lengthM:35,oneway:"yes",wayId:123,ref:"Rapid"}));
 const dense={...data,graph:{nodes,edges}};
 const candidates=progressiveExitCandidates(dense,o,barriers,landing,pose,[],[],1);
 assert.ok(candidates.some(e=>e.highSpeed&&e.chain.length>7),JSON.stringify(candidates.map(e=>({chain:e.chain,angle:e.exitAngle}))));
 const result=chooseRollout(candidates,{nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]},0);
 assert.equal(result.exit.exitRef,"Rapid");assert.equal(result.exit.highSpeed,true);
});
test("an impossible deadline does not demote a feasible rapid exit when neither exit can meet it",()=>{
 const right={node:1,rolloutM:900,clearMs:40000,durationMs:60000},rapid={node:2,rolloutM:1500,clearMs:50000,durationMs:70000,highSpeed:true};
 assert.equal(chooseRollout([right,rapid],{nextArrivalAt:30000,nextArrivalId:5,waitingDepartures:[]},0).exit.node,2);
});

test("rapid exit with no verified onward route yields to another reachable rapid exit or ordinary exit only without pressure",()=>{
 const ordinary={node:1,rolloutM:900,clearMs:40000,durationMs:60000},rapid={node:2,rolloutM:1200,entryAlongM:1500,clearMs:50000,durationMs:65000,highSpeed:true},later={node:3,rolloutM:1800,entryAlongM:2100,clearMs:70000,durationMs:85000,highSpeed:true};
 const free={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]},stand={id:"G1",label:"G1"};
 const distance=e=>e.node===2?null:e.node===3?200:500;
 const choice=chooseRollout([ordinary,rapid,later],free,0,stand,distance);
 assert.equal(choice.exit.node,3);assert.equal(choice.decision.taxiM,200);
 assert.equal(chooseRollout([ordinary,rapid],free,0,stand,distance).exit.node,1);
 assert.equal(chooseRollout([ordinary,rapid,later],free,0,stand,e=>e.node===2?900:100).exit.node,2);
 assert.equal(chooseRollout([ordinary,rapid,later],{...free,waitingDepartures:[9]},0,stand,distance).exit.node,2);
 assert.equal(chooseRollout([ordinary,rapid,later],{...free,nextArrivalAt:55000},0,stand,distance).exit.node,1);
 assert.equal(chooseRollout([ordinary,rapid,later],free,0,stand,()=>null).exit.node,2);
 assert.equal(chooseRollout([ordinary,rapid,{...later,clearMs:130000,durationMs:150000}],free,0,stand,e=>e.node===3?200:null).exit.node,2);
 assert.deepEqual(chooseRollout([later,rapid,ordinary],free,0,stand,distance),choice);
});

test("optional earlier exit endpoint does not replace safe fallback without a verified route",()=>{
 const ordinary={node:1,rolloutM:900,clearMs:40000,durationMs:60000},rapid={node:2,rolloutM:1200,clearMs:50000,durationMs:65000,highSpeed:true},handoff={...rapid,releaseNodeId:7,clearMs:48000,durationMs:55000,onwardAlternative:true};
 const free={nextArrivalAt:null,nextArrivalId:null,waitingDepartures:[]},stand={id:"G1"};
 assert.equal(chooseRollout([ordinary,rapid,handoff],free,0,stand,()=>null).exit.releaseNodeId,undefined);
 assert.equal(chooseRollout([ordinary,rapid,handoff],free,0,stand,e=>e===handoff?200:null).exit.releaseNodeId,7);
 assert.equal(chooseRollout([ordinary,rapid,handoff],{...free,waitingDepartures:[9]},0,stand,e=>e===handoff?200:null).exit.releaseNodeId,undefined);
});

test("stopped native arrival retains a clear exit and can inspect a later mapped onward branch without teleportation",()=>{
 const later=p(90,2750),laterOut=p(135,350,later),branch=p(180,160,out);
 const native={...data,source:"x-plane-apt.dat",airportId:1,features:[
  {...data.features[0],nodeIds:[1,2,5,3]},
  {id:"xp-taxi/1",kind:"taxiway",xpMaxCode:"C"},
  {id:"xp-taxi/2",kind:"taxiway",xpMaxCode:"C"},
  {id:"xp-taxi/3",kind:"taxiway",xpMaxCode:"C"}],
  graph:{nodes:{...data.graph.nodes,5:{lat:later.lat,lon:later.lng},6:{lat:laterOut.lat,lon:laterOut.lng},7:{lat:branch.lat,lon:branch.lng}},edges:[
  {...data.graph.edges[0],wayId:"xp-taxi/1",ref:"A"},
  {from:5,to:6,kind:"taxiway",lengthM:350,oneway:"yes",wayId:"xp-taxi/2",ref:"B"},
  {from:4,to:7,kind:"taxiway",lengthM:160,oneway:"yes",wayId:"xp-taxi/3",ref:"C"}]}};
 const stopped={...p(90,1800),heading:90,groundSpeedKt:0,altitudeFt:1000,aglFt:0,airborne:false},l={...landing,stage:"Awaiting runway exit"};
 const probe=(vehicles=[],handoffs=true)=>progressiveExitCandidates(native,o,barriers,l,stopped,vehicles,[],1,"Normal",0,null,handoffs);
 const all=probe(),short=all.find(e=>e.node===2&&e.releaseNodeId===4),long=all.find(e=>e.node===2&&e.releaseNodeId===7);
 assert.ok(short);assert.ok(!short.onwardAlternative);assert.ok(long);assert.ok(long.onwardAlternative);
 assert.ok(!probe([],false).some(e=>e.releaseNodeId===7));
 for(const e of [short,long]){assert.ok(distance(exitPose(e,0,1000),stopped)*1852<.01);assert.equal(exitPose(e,0,1000).groundSpeedKt,0);}
 const blocked=probe([{id:2,modelId:"a320neo",pose:{...out,heading:135}}]);
 assert.ok(blocked.some(e=>e.node===5));assert.ok(blocked.every(e=>e.node!==2));
 assert.deepEqual(probe(),all);
});

import {createStableSweepScan as arrivalScan,liveRunwayIntrusion as arrivalIntrusion,liveShapesConflict as arrivalConflict} from "../src/liveAircraftGround.js";
import {exitRemainingShapes as remainingExitShapes} from "../src/progressiveRunwayExit.js";
import {capturePerformance as captureArrivalPerformance} from "../src/performanceDiagnostics.js";
test("exit clearance scan has exact uncached envelopes and first clear time",()=>{
 const replay=captureArrivalPerformance(()=>progressiveExitCandidates(data,o,barriers,landing,pose,[],[],1));
 assert.ok(replay.value.length);
 assert.equal(replay.counts["poe-arrival-exit-searches"],1);
 assert.equal(replay.counts["poe-arrival-exit-candidates"],replay.value.length);
 assert.ok(Number.isFinite(replay.timings["poe-detail-arrival-exit-plan"]));
 for(const e of replay.value){
  const scan=arrivalScan(e.path,o),shapes=barriers.filter(b=>b.key===plan.key||e.crossingKeys?.includes(b.key)).map(b=>b.shape);
  let first=e.durationMs;
  for(let ms=Math.ceil(e.brake.seconds)*1000;ms<e.durationMs;ms+=1000){
   const q=exitPose(e,ms,plan.fieldFt),uncached=remainingExitShapes(e,q,ms,o);
   assert.deepEqual(remainingExitShapes(e,q,ms,o,scan),uncached);
   if(first===e.durationMs&&!arrivalIntrusion(q,e.modelId,o,barriers).length&&!arrivalConflict(uncached,shapes))first=ms;
  }
  assert.equal(e.clearMs,first);
 }
});
