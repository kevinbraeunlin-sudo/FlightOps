import test from "node:test";
import assert from "node:assert/strict";
import {towerQueue,towerTakeoffProfile,towerRollPose,towerClimbPose,towerPlan} from "../src/progressiveTower.js";
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers} from "../src/liveAircraftGround.js";
import {physicalRunway} from "../src/runwayIdentity.js";
import {offset,distance} from "../src/runwayPlanning.js";
const o={id:1,lat:48.69,lng:9.22,elevationFt:1200},p=(bearing,m)=>offset(o,bearing,m/1852);
test("Tower queue uses actual holding arrival then scheduled time and id",()=>{
 assert.deepEqual(towerQueue([{id:3,holdingAt:1,scheduled:2},{id:1,holdingAt:2,scheduled:1},{id:2,holdingAt:1,scheduled:2}]).map(x=>x.id),[2,3,1]);
 assert.equal(physicalRunway("07L"),physicalRunway("25R"));assert.notEqual(physicalRunway("07L"),physicalRunway("07R"));
});
test("takeoff is continuous and model-dependent; OFF at full target speed",()=>{
 const perf=towerTakeoffProfile("a320neo"),heavy=towerTakeoffProfile("a380-800");
 assert.ok(heavy.rollM>perf.rollM);
 const plan={perf,start:o,rotation:p(90,perf.rollM),heading:90,fieldFt:1200,handoffSeconds:40};
 const start=towerRollPose(plan,0),mid=towerRollPose(plan,perf.seconds/2),end=towerRollPose(plan,perf.seconds);
 assert.equal(start.groundSpeedKt,0);assert.ok(Math.abs(mid.groundSpeedKt-perf.targetKt/2)<1e-8);
 assert.ok(Math.abs(distance(start,end)*1852-perf.rollM)<.01);assert.ok(Math.abs(end.groundSpeedKt-perf.targetKt)<1e-8);
 const off=towerClimbPose(plan,0),climb=towerClimbPose(plan,40);
 assert.ok(distance(end,off)*1852<.01);assert.ok(off.airborne&&climb.aglFt>=1000);
});
test("physical runway ownership and protected corridor conflict prevent double grants",()=>{
 const shape={x:0,y:0,u:{x:1,y:0},v:{x:0,y:1},halfLength:100,halfWidth:40};
 const plan={key:"07L/25R",ident:"07L",heading:90,start:o,shapes:[shape],lineShapes:[shape],readyShapes:[shape]};
 const owner={...plan,id:2,stage:"Takeoff"};
 assert.equal(towerCanLineUp(plan,[owner],[],1,o),false);
 assert.equal(towerCanLineUp(plan,[{...owner,key:"07R/25L"}],[],1,o),false);
 assert.equal(towerCanLineUp(plan,[{...owner,key:"07R/25L",shapes:[{...shape,y:500}]}],[],1,o),true);
 assert.equal(towerCanLineUp(plan,[],[{id:2,modelId:"a320neo",pose:{...o,heading:90}}],1,o),false);
});
test("mapped holding point produces a verified line-up and takeoff; wrong direction rejected",()=>{
 const threshold=o,opposite=p(90,3000),entry=p(90,20),line=p(90,100),south=offset(entry,180,200/1852);
 const origin=o,route={origin,destination:p(90,50000)},data={features:[{kind:"runway",ref:"09/27",geometry:[{lat:o.lat,lon:o.lng},{lat:opposite.lat,lon:opposite.lng}]}]};
 const ctx={profile:{homebase:o},environmentAt:at=>({wall:at,runways:{1:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:9842,surface:"ASP"}]},winds:{}})};
 const path=liveGroundPath([south,entry,line],"a320neo",22.5),barriers=runwayBarriers(data,o),limit=liveRunwayLimit(path,barriers,o,"09");
 const g={taxi:{runwayEnd:"09"},motion:{s:limit.distance,v:0,complete:true,kind:limit.kind}},t={id:1,modelId:"a320neo"};
 const plan=towerPlan(ctx,route,t,g,path,barriers,0);
 assert.ok(plan);assert.equal(plan.key,"09/27");assert.equal(plan.lineEnd,path.length);
 assert.equal(towerPlan(ctx,route,t,{...g,taxi:{runwayEnd:"27"}},path,barriers,0),null);
 assert.equal(towerPlan(ctx,route,t,g,path,[],0),null);
});

import {advanceLiveProgressiveDay,liveLabMarkers} from "../src/progressiveLiveLab.js";
test("live Tower advances an actual stopped holding aircraft through line-up, OFF and handoff with deterministic checkpoint replay",()=>{
 const threshold=o,opposite=p(90,3000),entry=p(90,20),line=p(90,100),south=offset(entry,180,200/1852);
 const route={id:1,origin:o,destination:p(90,50000)},data={features:[{kind:"runway",ref:"09/27",geometry:[{lat:o.lat,lon:o.lng},{lat:opposite.lat,lon:opposite.lng}]}]};
 const ctx={data,profile:{homebase:o,routes:[route]},environmentAt:at=>({wall:at,runways:{1:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:9842,surface:"ASP"}]},winds:{}})};
 const points=[south,entry,line],path=liveGroundPath(points,"a320neo",22.5),limit=liveRunwayLimit(path,runwayBarriers(data,o),o,"09");
 const key="1:0",g={stage:"Holding point",live:true,pose:livePose(path,limit.distance),motion:{s:limit.distance,v:0,complete:true,end:limit.distance,kind:limit.kind},taxi:{points,speedKt:22.5,runwayEnd:"09"}};
 const s={version:1,cursor:1000,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId:"a320neo",airportId:1,phase:"Holding point",phaseAt:1000,readyAt:0,flightKey:key}],records:{[key]:{aircraftId:1,routeId:1,scheduled:0,originId:1,destinationId:2,actual:{OUT:0},groundPreview:g}}};
 const a=advanceLiveProgressiveDay(s,2000,ctx);
 assert.equal(a.tails[0].phase,"Line-up");assert.equal(a.records[key].actual.OFF,undefined);
 const end=advanceLiveProgressiveDay(s,180000,ctx),z=end.records[key].groundPreview.tower;
 assert.equal(end.tails[0].phase,"Airborne");assert.equal(end.tails[0].airportId,null);assert.equal(z.stage,"Handoff");
 assert.ok(z.rollAt>z.grantedAt&&z.offAt>z.rollAt&&z.handoffAt>z.offAt);
 assert.equal(end.records[key].actual.OFF,z.offAt);assert.equal(end.records[key].actual.ON,undefined);assert.equal(end.records[key].actual.IN,undefined);
 assert.ok(end.records[key].groundPreview.pose.aglFt>=1000);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(advanceLiveProgressiveDay(s,30000,ctx))),180000,ctx),end);
 const gEnd=end.records[key].groundPreview;
 assert.equal(gEnd.departure.stage,"Climb");assert.equal(gEnd.departure.startedAt,z.handoffAt);
 assert.deepEqual(gEnd.departure.destination,{lat:route.destination.lat,lng:route.destination.lng});
 assert.ok(gEnd.pose.altitudeFt>gEnd.departure.initialPose.altitudeFt);
 assert.ok(distance(gEnd.pose,gEnd.departure.initialPose)>0);
 assert.equal(liveLabMarkers(end,{profile:ctx.profile,carriers:{1:"LAB"}}).length,1);
 assert.equal(towerOwners(end).length,0);
 const atHandoff=advanceLiveProgressiveDay(s,z.handoffAt,ctx),gHandoff=atHandoff.records[key].groundPreview;
 assert.deepEqual(gHandoff.pose,gHandoff.departure.initialPose);
 assert.deepEqual(gHandoff.pose,towerClimbPose(z.plan,z.plan.handoffSeconds));
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(atHandoff)),180000,ctx),end);
 const towerOnly=advanceLiveProgressiveDay(s,180000,{...ctx,departureEnabled:false});
 assert.equal(liveLabMarkers(towerOnly,{profile:ctx.profile,carriers:{1:"LAB"}}).length,0);
 const finished=advanceLiveProgressiveDay(end,900000,{...ctx,centerEnabled:false}),gFinished=finished.records[key].groundPreview;
 assert.equal(gFinished.departure.stage,"Complete");assert.equal(gFinished.pose.altitudeFt,10000);
 assert.equal(gFinished.centerHandoff.flightPlan.status,"Direct");
 assert.equal(gFinished.centerHandoff.status,"Awaiting Center");assert.deepEqual(gFinished.centerHandoff.pose,gFinished.pose);assert.equal(gFinished.centerHandoff.actualOff,z.offAt);assert.equal(gFinished.centerHandoff.flightKey,key);
 assert.equal(finished.records[key].actual.OFF,z.offAt);assert.equal(finished.records[key].actual.ON,undefined);assert.equal(finished.records[key].actual.IN,undefined);
 const withCenter=advanceLiveProgressiveDay(end,900000,ctx),cg=withCenter.records[key].groundPreview;
 assert.ok(cg.center);assert.deepEqual(cg.center.initialPose,cg.centerHandoff.pose);if(cg.center.stage==="Complete"){assert.equal(cg.approach.stage,"Unavailable");assert.equal(cg.landingHandoff,undefined);}assert.equal(cg.center.actualOff,z.offAt);
 assert.equal(withCenter.records[key].actual.ON,undefined);assert.equal(withCenter.records[key].actual.IN,undefined);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(advanceLiveProgressiveDay(end,360000,ctx))),900000,ctx),withCenter);
 const angled={...route,destination:p(45,50000)},angledCtx={...ctx,profile:{...ctx.profile,routes:[angled]}};
 const angledEnd=advanceLiveProgressiveDay(s,180000,angledCtx),ag=angledEnd.records[key].groundPreview;
 assert.equal(ag.departure.stage,"Climb");assert.ok(Math.abs(ag.pose.heading-ag.departure.initialPose.heading)>10);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(advanceLiveProgressiveDay(s,120000,angledCtx))),180000,angledCtx),angledEnd);
 const disabled=advanceLiveProgressiveDay(s,180000,{...ctx,towerEnabled:false});
 assert.equal(disabled.tails[0].phase,"Holding point");assert.equal(disabled.records[key].actual.OFF,undefined);
});

import {towerCanLineUp,towerTakeoffWait,towerWakeUntil,wakeCategory,wakeSeconds,towerOwners} from "../src/progressiveTower.js";
test("wake intervals follow actual OFF and survive handoff and JSON replay",()=>{
 assert.equal(wakeCategory("a380-800"),"super");assert.equal(wakeCategory("767-300er"),"heavy");assert.equal(wakeCategory("a320neo"),"medium");
 assert.equal(wakeSeconds("super","medium"),180);assert.equal(wakeSeconds("heavy","medium"),120);assert.equal(wakeSeconds("medium","medium"),60);
 const state={tails:[{id:1,modelId:"a380-800"}],records:{a:{aircraftId:1,groundPreview:{tower:{stage:"Handoff",offAt:1000,plan:{key:"09/27"}}}}}};
 assert.equal(towerWakeUntil(JSON.parse(JSON.stringify(state)),{key:"09/27"},"a320neo"),181000);
 assert.equal(towerWakeUntil(state,{key:"08L/26R"},"a320neo"),0);
});
test("same-direction rear line-up can coexist, but start remains exclusive and wake-gated",()=>{
 const shape=(x)=>({x,y:0,u:{x:1,y:0},v:{x:0,y:1},halfLength:25,halfWidth:25});
 const front={id:1,key:"09/27",ident:"09",heading:90,start:p(90,500),stage:"Takeoff",shapes:[shape(500)],fullShapes:[shape(500)]};
 const rear={key:"09/27",ident:"09",heading:90,start:p(90,100),lineShapes:[shape(100)],readyShapes:[shape(100)],shapes:[shape(100),shape(500)]};
 assert.ok(towerCanLineUp(rear,[front],[],2,o));
 assert.equal(towerCanLineUp({...rear,ident:"27"},[front],[],2,o),false);
 assert.equal(towerCanLineUp({...rear,lineShapes:[shape(500)]},[front],[],2,o),false);
 assert.equal(towerTakeoffWait(rear,[front],[],2,o,200000,180000),"Preceding runway traffic");
 assert.equal(towerTakeoffWait(rear,[],[],2,o,179999,180000),"Wake separation");
 assert.equal(towerTakeoffWait(rear,[],[],2,o,180000,180000),null);
});
test("two actual same-direction entries line up concurrently, then depart sequentially with wake spacing and checkpoint replay",()=>{
 const threshold=o,opposite=p(90,3600),origin=o,route={id:1,origin,destination:p(90,50000)};
 const data={features:[{kind:"runway",ref:"09/27",geometry:[{lat:o.lat,lon:o.lng},{lat:opposite.lat,lon:opposite.lng}]}]};
 const ctx={data,profile:{homebase:o,routes:[route]},environmentAt:at=>({wall:at,runways:{1:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:11811,surface:"ASP"}]},winds:{}})};
 const records={},tails=[];
 for(const [id,m,modelId] of [[1,500,"a320neo"],[2,20,"a320neo"]]){
  const entry=p(90,m),line=p(90,m+80),south=offset(entry,180,200/1852),points=[south,entry,line],path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,runwayBarriers(data,o),o,"09"),key="1:"+id;
  tails.push({id,modelId,airportId:1,phase:"Holding point",phaseAt:id*100,readyAt:0,flightKey:key});
  records[key]={aircraftId:id,routeId:1,scheduled:id,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:"Holding point",live:true,pose:livePose(path,limit.distance),motion:{s:limit.distance,v:0,complete:true,end:limit.distance,kind:limit.kind},taxi:{points,speedKt:22.5,runwayEnd:"09"}}};
 }
 const s={version:1,cursor:1000,groundMode:"live-outbound",initialStands:{},queue:[],tails,records};
 const a=advanceLiveProgressiveDay(s,2000,ctx);
 assert.equal(towerOwners(a).length,2);assert.ok(a.tails.every(t=>t.phase==="Line-up"));
 const end=advanceLiveProgressiveDay(s,350000,ctx),z1=end.records["1:1"].groundPreview.tower,z2=end.records["1:2"].groundPreview.tower;
 assert.equal(z1.stage,"Handoff");assert.equal(z2.stage,"Handoff");
 assert.ok(z2.linedUpAt<z1.handoffAt);assert.ok(z2.rollAt>=z1.offAt+60000&&z2.rollAt>=z1.handoffAt);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(advanceLiveProgressiveDay(s,30000,ctx))),350000,ctx),end);
});


test("completed line-up behind a departure no longer blocks takeoff; forward traffic and wake still block",()=>{
 const box=(x,y,halfLength=25,halfWidth=25)=>({x,y,u:{x:1,y:0},v:{x:0,y:1},halfLength,halfWidth});
 const local=(x,y)=>({lat:o.lat+y/111195,lng:o.lng+x/(111195*Math.cos(o.lat*Math.PI/180)),heading:90});
 const line=[box(-120,0),box(-60,0)],ready=[box(0,0)];
 const roll=box(500,0,525,25),climb=box(1500,0,525,25);
 const plan={key:"09/27",ident:"09",heading:90,start:o,lineShapes:line,readyShapes:ready,shapes:[...line,roll,climb]};
 const behind={id:2,modelId:"737-700",pose:local(-120,0)},ahead={id:2,modelId:"737-700",pose:local(300,0)};
 const now=200000;
 assert.equal(towerCanLineUp(plan,[],[behind],1,o),false);
 assert.equal(towerTakeoffWait(plan,[],[behind],1,o,now,0),null);
 assert.equal(towerTakeoffWait(plan,[],[ahead],1,o,now,0),"Runway corridor occupied");
 assert.equal(towerTakeoffWait(plan,[],[{...ahead,pose:local(0,0)}],1,o,now,0),"Runway corridor occupied");
 assert.equal(towerTakeoffWait(plan,[],[behind],1,o,now,now+1),"Wake separation");
 assert.equal(towerTakeoffWait(JSON.parse(JSON.stringify(plan)),[],[behind],1,o,now,0),null);
 assert.equal(towerTakeoffWait({...plan,lineShapes:undefined},[],[behind],1,o,now,0),"Runway corridor occupied");
 const crossing={id:3,key:"18/36",stage:"Runway crossing",shapes:[box(400,0)]};
 assert.equal(towerTakeoffWait(plan,[crossing],[],1,o,now,0),"Runway corridor occupied");
 assert.equal(towerTakeoffWait(plan,[{...crossing,key:plan.key,shapes:[box(-120,0)]}],[],1,o,now,0),"Preceding runway traffic");
});

import {landingPlan,beginLanding} from "../src/progressiveLanding.js";
import {stripController} from "../src/progressiveFlightStrip.js";
function mixedFinalFixture(){
 const threshold=o,opposite=p(90,3600),origin=o,entry=p(90,20),line=p(90,100),south=offset(entry,180,200/1852);
 const remote={...p(90,50000),id:2,elevationFt:1200};
 const data={features:[{kind:"runway",ref:"09/27",geometry:[threshold,opposite].map(q=>({lat:q.lat,lon:q.lng}))}]};
 const ctx={data,profile:{homebase:o,routes:[{id:1,origin,destination:remote},{id:2,origin:remote,destination:o}]},environmentAt:at=>({wall:at,runways:{1:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:11811,surface:"ASP"}]},winds:{}}),departureEnabled:false,approachControlEnabled:false,runwayExitEnabled:false,taxiInEnabled:false};
 const points=[south,entry,line],path=liveGroundPath(points,"a320neo",22.5),barriers=runwayBarriers(data,o),limit=liveRunwayLimit(path,barriers,o,"09");
 const g={stage:"Holding point",live:true,pose:livePose(path,limit.distance),motion:{s:limit.distance,v:0,complete:true,end:limit.distance,kind:limit.kind},taxi:{points,speedKt:22.5,runwayEnd:"09"}};
 const s={version:1,cursor:1000,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId:"a320neo",airportId:1,phase:"Holding point",phaseAt:1000,readyAt:0,flightKey:"1:0"}],records:{"1:0":{aircraftId:1,routeId:1,scheduled:0,originId:1,destinationId:2,actual:{OUT:0},groundPreview:g}}};
 function addFinal(state,nm){
  const at=state.cursor,runway={ident:"09",threshold,opposite,heading:90,lengthFt:11811};
  const pose={...offset(threshold,270,nm),heading:90,groundSpeedKt:180,altitudeFt:o.elevationFt+318*(nm+.22),aglFt:318*(nm+.22),airborne:true};
  const h={status:"Awaiting Tower landing",at,flightKey:"2:0",routeId:2,modelId:"a320neo",actualOff:-1000,pose,destinationId:1,runway,fieldFt:o.elevationFt};
  const plan=landingPlan(h,"a320neo",o,barriers);
  assert.ok(plan);
  state.tails.push({id:2,modelId:"a320neo",airportId:null,phase:"Airborne",phaseAt:at,flightKey:"2:0"});
  state.records["2:0"]={aircraftId:2,routeId:2,originId:2,destinationId:1,actual:{OUT:-2000,OFF:-1000},groundPreview:{live:true,stage:"Tower final",pose,approach:{stage:"Complete"},landingHandoff:h,landing:{...beginLanding(h,plan,at),clearance:{granted:false,reason:"Awaiting actual runway clearance check",at}}}};
  return state;
 }
 return {s,ctx,path,limit,addFinal};
}
test("live same-direction final: lined-up departure starts in a real time window and arrival clearance follows actual Tower release",()=>{
 const {s,ctx,addFinal}=mixedFinalFixture();
 let state=s;
 for(let i=0;i<180&&state.records["1:0"].groundPreview.tower?.stage!=="Line-up ready";i++)state=advanceLiveProgressiveDay(state,state.cursor+1000,ctx);
 const z=state.records["1:0"].groundPreview.tower;
 assert.equal(z?.stage,"Line-up ready");
 // Set a controlled synthetic final by the actual model's roll+protected
 // climb duration and the 30s threshold reserve, not a fabricated OFF.
 const nm=Math.max(3.6,(z.plan.perf.seconds+z.plan.handoffSeconds+35)*180/3600);
 assert.ok(nm<7,"fixture must exercise the close dynamic window");
 state=addFinal(state,nm);
 const checkpoint=structuredClone(state);
 let withheld=false,cleared=false,handedOff=false;
 for(let i=0;i<300;i++){
  state=advanceLiveProgressiveDay(state,state.cursor+1000,ctx);
  const d=state.records["1:0"],r=state.records["2:0"],tower=d.groundPreview.tower,l=r.groundPreview.landing;
  if(["Takeoff","Initial climb"].includes(tower.stage)){
   assert.equal(l.clearance?.granted,false);assert.equal(r.actual.ON,undefined);withheld=true;
  }
  if(tower.stage==="Handoff"){handedOff=true;if(l.clearance?.granted)cleared=true;}
  if(r.actual.ON!=null)break;
 }
 const d=state.records["1:0"],r=state.records["2:0"],tower=d.groundPreview.tower;
 assert.ok(withheld&&handedOff&&cleared);
 assert.ok(d.actual.OFF!=null&&r.actual.ON>tower.handoffAt);
 assert.deepEqual(advanceLiveProgressiveDay(checkpoint,state.cursor,ctx),state);
});
test("live Ground reaches a conflict-free runway holding point even with an imminent final; Tower alone withholds runway entry",()=>{
 const {s,ctx,path,limit,addFinal}=mixedFinalFixture();
 const g=s.records["1:0"].groundPreview;g.stage="Taxi-out";g.pose=livePose(path,0);g.motion={...g.motion,s:0,v:0,complete:false};s.tails[0].phase="Taxi-out";
 let state=addFinal(s,4.5),holding=false;
 for(let i=0;i<90;i++){
  state=advanceLiveProgressiveDay(state,state.cursor+1000,ctx);
  const d=state.records["1:0"],r=state.records["2:0"],q=d.groundPreview;
  assert.equal(q.tower,undefined);assert.equal(d.actual.OFF,undefined);
  if(q.stage==="Holding point"){assert.equal(q.motion.s,limit.distance);assert.equal(q.motion.v,0);assert.equal(stripController(d,state.tails[0]),"Tower");assert.ok(Number.isFinite(d.towerContactAt));holding=true;break;}
  assert.equal(q.stage,"Taxi-out");assert.equal(stripController(d,state.tails[0]),"Ground");
  assert.equal(r.actual.ON,undefined);
 }
 assert.ok(holding,"ordinary taxi must not be vetoed by airborne final traffic");
 state=advanceLiveProgressiveDay(state,state.cursor+1000,ctx);
 assert.equal(state.records["1:0"].groundPreview.stage,"Holding point");
 assert.equal(state.records["1:0"].groundPreview.towerWait,"Arrival window insufficient");
});

import {landingOwners} from "../src/progressiveLanding.js";
import {liveRunwayIntrusion,liveShape,liveShapesConflict} from "../src/liveAircraftGround.js";
function runMixedTowerQueue(secondFinalNm,expectBetween){
 const threshold=o,opposite=p(90,3600),origin=o,remote={...p(90,50000),id:2,elevationFt:1200};
 const entry=p(90,20),line=p(90,100),south=offset(entry,180,650/1852);
 const e1=p(90,2200),e2=p(90,2800),out1=offset(e1,135,350/1852),out2=offset(e2,45,350/1852);
 const xy=q=>({lat:q.lat,lon:q.lng});
 const data={features:[{id:1,kind:"runway",ref:"09/27",nodeIds:[1,2,3,4],geometry:[threshold,e1,e2,opposite].map(xy)}],graph:{nodes:Object.fromEntries([threshold,e1,e2,opposite,out1,out2].map((q,i)=>[i+1,xy(q)])),edges:[{from:2,to:5,kind:"taxiway",lengthM:350,oneway:"yes"},{from:3,to:6,kind:"taxiway",lengthM:350,oneway:"yes"}]}};
 const ctx={data,profile:{homebase:o,routes:[{id:1,origin,destination:remote},{id:2,origin:remote,destination:o}]},environmentAt:at=>({wall:at,runways:{1:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:11811,surface:"ASP"}]},winds:{}}),departureEnabled:false,approachControlEnabled:false,earlyStandEnabled:false,taxiInEnabled:false};
 const points=[south,entry,line],path=liveGroundPath(points,"a320neo",22.5),barriers=runwayBarriers(data,o),limit=liveRunwayLimit(path,barriers,o,"09");
 assert.equal(limit.kind,"holding point");assert.ok(limit.distance>300);
 const start=1000,state={version:1,cursor:start,groundMode:"live-outbound",initialStands:{},queue:[],tails:[],records:{}};
 for(const id of [1,2,3]){
  const key="d:"+id,s=limit.distance-(id-1)*110,phase=id===1?"Holding point":"Taxi-out";
  state.tails.push({id,modelId:"a320neo",airportId:1,phase,phaseAt:start,readyAt:0,flightKey:key});
  state.records[key]={aircraftId:id,routeId:1,scheduled:id,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:phase,live:true,pose:livePose(path,s),motion:{s,v:0,complete:id===1,end:limit.distance,kind:limit.kind},taxi:{points,speedKt:22.5,runwayEnd:"09"}}};
 }
 for(const [id,nm] of [[4,8.5],[5,secondFinalNm]]){
  const key="a:"+id,runway={ident:"09",threshold,opposite,heading:90,lengthFt:11811};
  const pose={...offset(threshold,270,nm),heading:90,groundSpeedKt:180,altitudeFt:o.elevationFt+318*(nm+.22),aglFt:318*(nm+.22),airborne:true};
  const h={status:"Awaiting Tower landing",at:start,flightKey:key,routeId:2,modelId:"a320neo",actualOff:-1000,pose,destinationId:1,runway,fieldFt:o.elevationFt};
  const plan=landingPlan(h,"a320neo",o,barriers);assert.ok(plan);
  state.tails.push({id,modelId:"a320neo",airportId:null,phase:"Airborne",phaseAt:start,flightKey:key});
  state.records[key]={aircraftId:id,routeId:2,originId:2,destinationId:1,actual:{OUT:-2000,OFF:-1000},groundPreview:{live:true,stage:"Tower final",pose,approach:{stage:"Complete"},landingHandoff:h,landing:{...beginLanding(h,plan,start),clearance:{granted:false,reason:"Awaiting actual runway clearance check",at:start}}}};
 }
 let s=state,checkpoint=null,held=false,withheld=false,following=false,arrivalsReleased=false;
 const evidence=()=>Object.fromEntries(Object.entries(s.records).map(([k,r])=>{const g=r.groundPreview;return [k,{stage:g.stage,off:r.actual.OFF,on:r.actual.ON,hold:r.towerContactAt,roll:g.tower?.rollAt,handoff:g.tower?.handoffAt,clear:g.landing?.vacatedAt,reason:g.towerWait??g.reason,exitReason:g.landing?.exitReason,blocker:g.blocker}]}));
 for(let i=0;i<1000;i++){
  s=advanceLiveProgressiveDay(s,s.cursor+1000,ctx);
  const owners=towerOwners(s,1),land=landingOwners(s,1,o);
  const dep=owners.filter(x=>["Takeoff","Initial climb"].includes(x.stage));
  assert.ok(dep.length<=1,"more than one active takeoff on same physical runway");
  const actualLand=land.filter(x=>["Landing roll","Runway exit","Awaiting runway exit"].includes(x.stage));
  assert.ok(!dep.length||!actualLand.length,"takeoff overlaps actual runway landing occupancy");
  for(const id of [4,5]){
   const r=s.records["a:"+id],l=r.groundPreview.landing;
   if(l.stage==="Final"&&dep.length){assert.equal(l.clearance?.granted,false);withheld=true;}
   assert.notEqual(l.stage,"Go-around",JSON.stringify(evidence()));
  }
  const first=s.records["d:1"],second=s.records["d:2"],third=s.records["d:3"];
  if(second.groundPreview.stage==="Taxi-out"&&third.groundPreview.stage==="Taxi-out")following=true;
  if(second.groundPreview.stage==="Holding point"&&second.groundPreview.towerWait){held=true;assert.equal(stripController(second,s.tails.find(t=>t.id===2)),"Tower");}
  if(!checkpoint&&held&&withheld)checkpoint=structuredClone(s);
  for(const t of s.tails.filter(t=>t.airportId===1)){
   const r=s.records[t.flightKey],g=r.groundPreview;
   if(!g.pose||g.pose.airborne)continue;
   const own=[...owners,...land].filter(o=>o.id===t.id);
   assert.ok(liveRunwayIntrusion(g.pose,t.modelId,o,barriers).every(key=>own.some(x=>x.key===key)),JSON.stringify(evidence()));
  }
  const ground=s.tails.filter(t=>t.airportId===1&&!s.records[t.flightKey].groundPreview.pose?.airborne);
  for(let a=0;a<ground.length;a++)for(let b=a+1;b<ground.length;b++){
   const x=ground[a],y=ground[b],u=s.records[x.flightKey].groundPreview.pose,v=s.records[y.flightKey].groundPreview.pose;
   assert.ok(!liveShapesConflict([liveShape(u,x.modelId,o)],[liveShape(v,y.modelId,o)]),"ground protection overlap "+JSON.stringify(evidence()));
  }
  arrivalsReleased=[4,5].every(id=>Number.isFinite(s.records["a:"+id].groundPreview.landing.vacatedAt));
  if(arrivalsReleased&&[first,second,third].every(r=>r.groundPreview.tower?.stage==="Handoff"))break;
 }
 const d=[1,2,3].map(id=>s.records["d:"+id]),a=[4,5].map(id=>s.records["a:"+id]);
 assert.ok(arrivalsReleased&&d.every(r=>Number.isFinite(r.actual.OFF)&&r.groundPreview.tower?.stage==="Handoff"),JSON.stringify(evidence()));
 assert.ok(d[0].groundPreview.tower.handoffAt<a[0].actual.ON,JSON.stringify(evidence()));
 assert.ok(d[1].actual.OFF>d[0].actual.OFF&&d[2].actual.OFF>d[1].actual.OFF,JSON.stringify(evidence()));
 for(let i=1;i<d.length;i++)assert.ok(d[i].groundPreview.tower.rollAt>=d[i-1].actual.OFF+60000);
 for(const r of d.slice(1))assert.ok(r.groundPreview.tower.rollAt>=a[0].groundPreview.landing.vacatedAt,JSON.stringify(evidence()));
 assert.ok(a[1].actual.ON>a[0].groundPreview.landing.vacatedAt);
 assert.ok(held&&withheld&&following&&checkpoint,JSON.stringify(evidence()));
 assert.deepEqual(advanceLiveProgressiveDay(checkpoint,s.cursor,ctx),s);
 const firstClear=a[0].groundPreview.landing.vacatedAt,secondOn=a[1].actual.ON,secondClear=a[1].groundPreview.landing.vacatedAt;
 if(expectBetween){
  assert.ok(d[1].groundPreview.tower.rollAt>=firstClear&&d[1].groundPreview.tower.handoffAt<secondOn,"usable gap between arrivals was missed "+JSON.stringify(evidence()));
  assert.ok(d[2].groundPreview.tower.rollAt>=secondClear,"third departure must not consume the same arrival window "+JSON.stringify(evidence()));
 }else{
  assert.ok(d.slice(1).every(r=>r.groundPreview.tower.rollAt>=secondClear),"no safe inter-arrival gap "+JSON.stringify(evidence()));
 }
 console.log("TOWER_QUEUE_MIXED "+JSON.stringify({secondFinalNm,expectBetween,timeline:evidence(),held,withheld,following,replay:true}));
}
test("three queued departures and two simultaneous finals use actual runway windows, releases and wake spacing",()=>runMixedTowerQueue(15.5,false));
test("wider spacing between two finals is used for one additional departure, not blocked until both land",()=>runMixedTowerQueue(19.5,true));
import {performanceProfile,casToTas,PERFORMANCE_VERSION} from "../src/flightPerformance.js";
function runFleetTowerQueue(secondFinalNm){
 const threshold=o,opposite=p(90,4500),origin=o,remote={...p(90,50000),id:2,elevationFt:1200};
 const entry=p(90,20),line=p(90,100),south=offset(entry,180,950/1852);
 const e1=p(90,3000),e2=p(90,3800),out1=offset(e1,135,600/1852),out2=offset(e2,45,600/1852);
 const xy=q=>({lat:q.lat,lon:q.lng});
 const data={features:[{id:1,kind:"runway",ref:"09/27",nodeIds:[1,2,3,4],geometry:[threshold,e1,e2,opposite].map(xy)}],graph:{nodes:Object.fromEntries([threshold,e1,e2,opposite,out1,out2].map((q,i)=>[i+1,xy(q)])),edges:[{from:2,to:5,kind:"taxiway",lengthM:600,oneway:"yes"},{from:3,to:6,kind:"taxiway",lengthM:600,oneway:"yes"}]}};
 const ctx={data,profile:{homebase:o,routes:[{id:1,origin,destination:remote},{id:2,origin:remote,destination:o}]},environmentAt:at=>({wall:at,runways:{1:[{le:"09",he:"27",lePoint:threshold,hePoint:opposite,lengthFt:14764,surface:"ASP"}]},winds:{}}),departureEnabled:false,approachControlEnabled:false,earlyStandEnabled:false,taxiInEnabled:false};
 const points=[south,entry,line],barriers=runwayBarriers(data,o),models={1:"777-300er",2:"a320neo",3:"e190",4:"787-9",5:"a380-800"};
 const start=1000,state={version:1,cursor:start,groundMode:"live-outbound",performanceVersion:PERFORMANCE_VERSION,initialStands:{},queue:[],tails:[],records:{}};
 for(const id of [1,2,3]){
  const modelId=models[id],path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,barriers,o,"09");assert.equal(limit.kind,"holding point");const key="d:"+id,s=limit.distance-(id-1)*160,phase=id===1?"Holding point":"Taxi-out";
  state.tails.push({id,modelId,airportId:1,phase,phaseAt:start,readyAt:0,flightKey:key});
  state.records[key]={aircraftId:id,routeId:1,scheduled:id,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:phase,live:true,pose:livePose(path,s),motion:{s,v:0,complete:id===1,end:limit.distance,kind:limit.kind},taxi:{points,speedKt:22.5,runwayEnd:"09"}}};
 }
 for(const [id,nm] of [[4,12],[5,secondFinalNm]]){
  const modelId=models[id],key="a:"+id,runway={ident:"09",threshold,opposite,heading:90,lengthFt:14764};
  const pose={...offset(threshold,270,nm),heading:90,groundSpeedKt:casToTas(performanceProfile(modelId).approachIAS+20,o.elevationFt+318*(nm+.22)),altitudeFt:o.elevationFt+318*(nm+.22),aglFt:318*(nm+.22),airborne:true};
  const h={status:"Awaiting Tower landing",at:start,flightKey:key,routeId:2,modelId,actualOff:-1000,pose,destinationId:1,runway,fieldFt:o.elevationFt};
  const plan=landingPlan(h,modelId,o,barriers);assert.ok(plan);
  state.tails.push({id,modelId,airportId:null,phase:"Airborne",phaseAt:start,flightKey:key});
  state.records[key]={aircraftId:id,routeId:2,originId:2,destinationId:1,actual:{OUT:-2000,OFF:-1000},groundPreview:{live:true,stage:"Tower final",pose,approach:{stage:"Complete"},landingHandoff:h,landing:{...beginLanding(h,plan,start),clearance:{granted:false,reason:"Awaiting actual runway clearance check",at:start}}}};
 }
 let s=state,checkpoint=null,held=false,withheld=false,following=false,arrivalsReleased=false;
 const evidence=()=>Object.fromEntries(Object.entries(s.records).map(([k,r])=>{const g=r.groundPreview;return [k,{stage:g.stage,off:r.actual.OFF,on:r.actual.ON,hold:r.towerContactAt,roll:g.tower?.rollAt,handoff:g.tower?.handoffAt,clear:g.landing?.vacatedAt,reason:g.towerWait??g.reason,exitReason:g.landing?.exitReason,landingReason:g.landing?.reason,decision:g.landing?.decisionEvidence,vapp:g.landing?.plan?.vappIasKt,pose:g.pose,blocker:g.blocker}]}));
 for(let i=0;i<1800;i++){
  s=advanceLiveProgressiveDay(s,s.cursor+1000,ctx);
  const owners=towerOwners(s,1),land=landingOwners(s,1,o);
  const dep=owners.filter(x=>["Takeoff","Initial climb"].includes(x.stage));
  assert.ok(dep.length<=1,"more than one active takeoff on same physical runway");
  const actualLand=land.filter(x=>["Landing roll","Runway exit","Awaiting runway exit"].includes(x.stage));
  assert.ok(!dep.length||!actualLand.length,"takeoff overlaps actual runway landing occupancy");
  for(const id of [4,5]){
   const r=s.records["a:"+id],l=r.groundPreview.landing;
   if(l.stage==="Final"&&dep.length){assert.equal(l.clearance?.granted,false);withheld=true;}
   assert.notEqual(l.stage,"Go-around",JSON.stringify(evidence()));
  }
  const first=s.records["d:1"],second=s.records["d:2"],third=s.records["d:3"];
  if(second.groundPreview.stage==="Taxi-out"&&third.groundPreview.stage==="Taxi-out")following=true;
  if(second.groundPreview.stage==="Holding point"&&second.groundPreview.towerWait){held=true;assert.equal(stripController(second,s.tails.find(t=>t.id===2)),"Tower");}
  if(!checkpoint&&held&&withheld)checkpoint=structuredClone(s);
  for(const t of s.tails.filter(t=>t.airportId===1)){
   const r=s.records[t.flightKey],g=r.groundPreview;
   if(!g.pose||g.pose.airborne)continue;
   const own=[...owners,...land].filter(o=>o.id===t.id);
   assert.ok(liveRunwayIntrusion(g.pose,t.modelId,o,barriers).every(key=>own.some(x=>x.key===key)),JSON.stringify(evidence()));
  }
  const ground=s.tails.filter(t=>t.airportId===1&&!s.records[t.flightKey].groundPreview.pose?.airborne);
  for(let a=0;a<ground.length;a++)for(let b=a+1;b<ground.length;b++){
   const x=ground[a],y=ground[b],u=s.records[x.flightKey].groundPreview.pose,v=s.records[y.flightKey].groundPreview.pose;
   assert.ok(!liveShapesConflict([liveShape(u,x.modelId,o)],[liveShape(v,y.modelId,o)]),"ground protection overlap "+JSON.stringify(evidence()));
  }
  arrivalsReleased=[4,5].every(id=>Number.isFinite(s.records["a:"+id].groundPreview.landing.vacatedAt));
  if(arrivalsReleased&&[first,second,third].every(r=>r.groundPreview.tower?.stage==="Handoff"))break;
 }
 const d=[1,2,3].map(id=>s.records["d:"+id]),a=[4,5].map(id=>s.records["a:"+id]);
 assert.ok(arrivalsReleased&&d.every(r=>Number.isFinite(r.actual.OFF)&&r.groundPreview.tower?.stage==="Handoff"),JSON.stringify(evidence()));
 assert.ok(d[0].groundPreview.tower.handoffAt<a[0].actual.ON,JSON.stringify(evidence()));
 assert.ok(d[1].actual.OFF>d[0].actual.OFF&&d[2].actual.OFF>d[1].actual.OFF,JSON.stringify(evidence()));
 for(let i=1;i<d.length;i++)assert.ok(d[i].groundPreview.tower.rollAt>=d[i-1].actual.OFF+1000*wakeSeconds(wakeCategory(models[i]),wakeCategory(models[i+1])));
 for(const r of d.slice(1))assert.ok(r.groundPreview.tower.rollAt>=a[0].groundPreview.landing.vacatedAt,JSON.stringify(evidence()));
 assert.ok(a[1].actual.ON>a[0].groundPreview.landing.vacatedAt);
 assert.ok(held&&withheld&&following&&checkpoint,JSON.stringify(evidence()));
 assert.deepEqual(advanceLiveProgressiveDay(checkpoint,s.cursor,ctx),s);
 assert.notEqual(a[0].groundPreview.landing.plan.vappIasKt,a[1].groundPreview.landing.plan.vappIasKt);
 console.log("TOWER_FLEET "+JSON.stringify({secondFinalNm,models,timeline:evidence(),vapp:a.map(r=>r.groundPreview.landing.plan.vappIasKt),rollSeconds:d.map(r=>r.groundPreview.tower.plan.perf.seconds),replay:true}));
}
test("mixed heavy medium and super fleet uses individual performance and actual runway releases",()=>runFleetTowerQueue(24));
test("provisional wake matrix distinguishes super heavy and medium leaders",()=>{
 assert.equal(wakeSeconds(wakeCategory("a380-800"),wakeCategory("e190")),180);
 assert.equal(wakeSeconds(wakeCategory("777-300er"),wakeCategory("a320neo")),120);
 assert.equal(wakeSeconds(wakeCategory("a320neo"),wakeCategory("e190")),60);
});

 test("McDonnell Douglas variants use Heavy wake",()=>{for(const id of ["dc-10","dc-10f","md-11","md-11f"])assert.equal(wakeCategory(id),"heavy");});

import {arrivalWakeGapNm,finalWakeGapNm} from "../src/wakeSeparation.js";
test("Shared arrival wake matrix is directional and independent of departure timers",()=>{const cats=["super","heavy","medium","light"],expected=[[3,5,7,8],[3,4,5,6],[3,3,3,5],[3,3,3,3]];for(let i=0;i<4;i++)for(let j=0;j<4;j++)assert.equal(arrivalWakeGapNm(cats[i],cats[j]),expected[i][j]);assert.equal(finalWakeGapNm("a380-800","md-11"),5);assert.equal(finalWakeGapNm("md-11","a320neo"),5);assert.equal(wakeSeconds("super","heavy"),120);assert.throws(()=>arrivalWakeGapNm("unknown","medium"));});

import {arrivalMergeBudget,coordinateApproaches,approachRunwayKey,latestHandoffsByRunway} from "../src/progressiveApproachControl.js";
test("Arrival merge budget uses directional distance and leader speed rather than departure timer",()=>{const leader={modelId:"a380-800",pose:{groundSpeedKt:150,altitudeFt:0},approach:{}},follower={modelId:"a320neo"};const budget=arrivalMergeBudget(leader,follower);assert.equal(budget.requiredNm,7);assert.ok(budget.requiredSeconds>=168);assert.equal(arrivalMergeBudget({...leader,modelId:"a320neo"},{modelId:"a380-800"}).requiredNm,3);});

import {extendDownwind,finalCoordinates,MAX_DOWNWIND_EXTENSION_NM,stepApproach} from "../src/progressiveApproach.js";
test("Extended downwind shifts both fixes without mutating state and is bounded",()=>{const runway={heading:90,threshold:o},base=offset(offset(o,270,13),180,5),intercept=offset(o,270,13),a={stage:"Downwind",runway,points:{start:o,base,intercept,side:1}};const b=extendDownwind(a,3);assert.equal(b.downwindExtensionNm,3);assert.ok(Math.abs(finalCoordinates(runway,b.points.intercept).alongNm-16)<.001);assert.ok(Math.abs(distance(base,b.points.base)-3)<.001);assert.equal(a.points.base,base);assert.equal(extendDownwind(b,100).downwindExtensionNm,MAX_DOWNWIND_EXTENSION_NM);assert.equal(extendDownwind({...a,stage:"Base"},3).points,a.points);assert.deepEqual(extendDownwind(a,3),b);});

test("Five-model approach sequencing exercises real downwind motion and deterministic replay",()=>{
 const runway={ident:"09",heading:90,threshold:o,opposite:offset(o,90,2.5),lengthFt:14764},models=["a380-800","777-300er","md-11f","a320neo","e190"];
 const base=offset(offset(o,270,13),180,5),intercept=offset(o,270,13),start=offset(offset(o,90,2),180,5);
 const initial=models.map((modelId,i)=>{const pose={...offset(start,270,12-i*3),heading:270,groundSpeedKt:220,altitudeFt:o.elevationFt+3800,aglFt:3800,airborne:true};return {id:i+1,modelId,pose,approach:{stage:"Downwind",modelId,performanceVersion:PERFORMANCE_VERSION,destinationId:1,runway,fieldFt:o.elevationFt,points:{start,base,intercept,side:1},initialPose:pose,startedAt:1000,lastAt:1000,legStartedAt:1000}}});
 function run(rows){let extended=false,restricted=false;const evidence=[];for(let t=2000;t<=61000;t+=1000){const commands=coordinateApproaches(rows,[],[],t-1000);rows=rows.map(row=>{const c=commands.find(x=>x.id===row.id)?.command;const next=stepApproach(row.approach,row.pose,t,c);assert.ok(distance(row.pose,next.pose)<.1);assert.ok(next.pose.airborne);assert.ok((next.approach.downwindExtensionNm??0)<=8);extended||=(next.approach.downwindExtensionNm??0)>0;restricted||=Number.isFinite(c?.speedIasKt);return {...row,...next};});}for(const row of rows)evidence.push({model:row.modelId,stage:row.approach.stage,extension:row.approach.downwindExtensionNm??0,ias:row.pose.iasKt});return {rows,extended,restricted,evidence};}
 const result=run(structuredClone(initial));assert.ok(result.restricted);assert.deepEqual(run(structuredClone(initial)),result);console.log("MIXED_APPROACH_MOTION "+JSON.stringify({extended:result.extended,restricted:result.restricted,rows:result.evidence,replay:true}));
});

test("Approach historical handoff index matches stable legacy selection across runways and airports",()=>{
 const history=Array.from({length:5000},(_,i)=>({destinationId:i%7+1,runway:{ident:i%3===0?"09":i%3===1?"27":"18"},at:(i*97)%11300,modelId:i%2?"a380-800":"a320neo"}));
 const first={destinationId:1,runway:{ident:"09"},at:12000,modelId:"a380-800"};
 history.push(first,{...first,runway:{ident:"27"},modelId:"a320neo"},{...first,at:13000},{...first,runway:{ident:"invalid"}});
 const keys=new Set(["1:09/27","2:09/27","3:18/36","99:09/27"]);
 for(const at of [0,500,7000,12000,13000,100000000]){
  const index=latestHandoffsByRunway(history,at,keys);
  for(const key of keys)assert.equal(index.get(key),history.filter(h=>approachRunwayKey(h)===key&&h.at<=at).sort((a,b)=>b.at-a.at)[0]);
  if(at===12000)assert.equal(index.get("1:09/27"),first);
 }
 assert.equal(latestHandoffsByRunway(history,12000,new Set()).size,0);
});

import {createRunwayRecordIndex} from "../src/progressiveRunwayHistory.js";
import {arrivalWakeUntil} from "../src/progressiveArrivalWindow.js";
test("private runway history index preserves exact ownership and wake across airports, categories and lifecycle copies",()=>{
 const key="09/27",p1={key,airportId:1},p2={key,airportId:2},records={};
 for(let i=0;i<5000;i++){
  const airportId=i%2+1,modelId=["a380-800","777-300er","a320neo"][i%3],at=i*1000;
  records["old:"+i]={status:"complete",aircraftId:i+10,originId:airportId,destinationId:airportId,actual:{ON:at+10,IN:at+20},groundPreview:{stage:"On-block",tower:{stage:"Handoff",offAt:at,plan:{key,airportId,modelId}},landing:{stage:"Vacated",modelId,plan:{key,airportId}}}};
 }
 const oldHeavy=records["old:0"];oldHeavy.groundPreview.tower.offAt=6000000;
 const legacy={status:"complete",aircraftId:1,originId:1,actual:{IN:0},groundPreview:{stage:"On-block",tower:{stage:"Handoff",offAt:7000000,plan:{key,airportId:1}}}};
 records.legacy=legacy;
 records.active={aircraftId:1,originId:1,actual:{},groundPreview:{tower:{stage:"Line-up",plan:{...p1,shapes:[],lineShapes:[]},grantedAt:8000000}}};
 records.uncleared={status:"complete",aircraftId:2,originId:2,actual:{IN:0},groundPreview:{stage:"On-block",crossing:{plan:{key,shapes:[]},grantedAt:1}}};
 const s={records,tails:[{id:1,modelId:"a320neo",flightKey:"active"}],queue:[],ghostArchive:[]},idx=createRunwayRecordIndex(s);
 assert.equal(idx.dynamicCount,3);
 function compare(state){
  for(const airportId of [null,1,2,3]){
   assert.deepEqual(idx.tower(state,airportId),towerOwners(state,airportId));
   assert.deepEqual(idx.landing(state,airportId),landingOwners(state,airportId));
   for(const model of ["a320neo","a380-800","777-300er"]){
    const plan={key,airportId};
    assert.equal(idx.departureWake(state,plan,model),towerWakeUntil(state,plan,model));
    if(airportId!=null)assert.equal(idx.arrivalWake(state,airportId,plan,model),arrivalWakeUntil(state,airportId,plan,model));
   }
  }
 }
 compare(s);
 const next=JSON.parse(JSON.stringify(s));next.tails[0].modelId="a380-800";
 next.records.active.groundPreview.tower.stage="Handoff";next.records.active.groundPreview.tower.offAt=9000000;next.records.active.groundPreview.tower.plan.modelId="777-300er";
 next.records.uncleared.groundPreview.crossing.clearedAt=9000000;
 next.ghostArchive.push({...next.records.active,groundPreview:{tower:{stage:"Handoff",offAt:9500000,plan:{...p2,modelId:"a380-800"}}}});
 compare(next);delete next.records.active;compare(next);
});
