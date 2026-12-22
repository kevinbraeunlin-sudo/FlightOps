import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers,liveRunwayIntrusion,stepLiveGround} from "../src/liveAircraftGround.js";
import {crossingPlan,crossingCanGrant,crossingOwners,crossingGrantBlocker} from "../src/progressiveRunwayCrossing.js";
import {towerTakeoffWait,towerCanLineUp,towerOwners} from "../src/progressiveTower.js";
const o={id:1,lat:48.69,lng:9.22},p=(x,y)=>offset(offset(o,90,x/1852),0,y/1852),modelId="a320neo";
const feature=(ref,y)=>({kind:"runway",ref,geometry:[p(-1500,y),p(1500,y)].map(q=>({lat:q.lat,lon:q.lng}))});
const data={features:[feature("09/27",0),feature("09L/27R",450)]},barriers=runwayBarriers(data,o),points=[p(0,-200),p(0,200),p(0,450),p(100,450)];
const path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,barriers,o,"09L");
const hold={s:limit.distance,end:limit.distance,kind:limit.kind,v:0,complete:true};
test("mapped crossing ends fully clear, preserves original next departure hold",()=>{
 assert.equal(limit.kind,"runway crossing required");
 const plan=crossingPlan(path,hold,barriers,o,"09L");assert.ok(plan);assert.equal(plan.key,"09/27");
 assert.ok(plan.end>plan.from);assert.deepEqual(liveRunwayIntrusion(livePose(path,plan.end),modelId,o,barriers),[]);
 assert.equal(plan.next.kind,"holding point");assert.ok(plan.next.distance>plan.end);
 assert.equal(crossingPlan(path,{...hold,complete:false},barriers,o,"09L"),null);
 assert.equal(crossingPlan(path,hold,barriers,o,"09"),null);
 assert.equal(crossingPlan(path,hold,barriers.map(b=>({...b,key:null})),o,"09L"),null);
});
test("no crossing if it returns to the same side or ends inside the runway",()=>{
 for(const pts of [[p(0,-200),p(0,0),p(100,0)],[p(0,-200),p(0,0),p(100,0),p(100,-200)]]){
 const q=liveGroundPath(pts,modelId,22.5),m=liveRunwayLimit(q,barriers,o,"09L");
 assert.equal(crossingPlan(q,{s:m.distance,kind:m.kind,v:0,complete:true},barriers,o,"09L"),null);
 }
});
test("crossing and takeoff share physical runway ownership and protected corridor",()=>{
 const plan=crossingPlan(path,hold,barriers,o,"09L");assert.ok(plan);
 const state={records:{a:{aircraftId:1,groundPreview:{crossing:{plan,grantedAt:0}}}}};
 const owner=towerOwners(state);assert.equal(owner.length,1);assert.equal(owner[0].stage,"Runway crossing");
 assert.equal(crossingCanGrant(plan,owner,[],2,o),false);
 assert.equal(towerTakeoffWait({key:plan.key,ident:"09",shapes:plan.shapes},owner,[],2,o,0,0),"Preceding runway traffic");
 assert.equal(towerCanLineUp({key:plan.key,ident:"09",lineShapes:plan.shapes,readyShapes:[],shapes:plan.shapes},owner,[],2,o),false);
 assert.equal(crossingCanGrant(plan,[],[{id:3,modelId,pose:{...p(0,0),heading:90}}],1,o),false);
 assert.ok(crossingCanGrant(plan,[],[],1,o));
});
test("AFC physically moves crossing aircraft to protected exit without intrusion on other runway",()=>{
 const plan=crossingPlan(path,hold,barriers,o,"09L");assert.ok(plan);
 let v={id:1,modelId,path,s:plan.from,v:0,end:plan.end,pose:livePose(path,plan.from),priority:1};
 const owner=[{id:1,key:plan.key,shapes:plan.shapes}];let entered=false;
 for(let i=0;i<180&&!v.complete;i++){
 [v]=stepLiveGround([v],o,owner);
 const keys=liveRunwayIntrusion(v.pose,modelId,o,barriers);assert.ok(keys.every(k=>k===plan.key));entered ||= keys.length>0;
 }
 assert.ok(entered&&v.complete);assert.equal(v.v,0);assert.deepEqual(liveRunwayIntrusion(v.pose,modelId,o,barriers),[]);
});
import {advanceLiveProgressiveDay} from "../src/progressiveLiveLab.js";
test("integrated crossing releases runway and continues original taxi to departure hold",()=>{
 const key="1:0",route={id:1,origin:o,destination:p(50000,0)},ctx={data,profile:{homebase:o,routes:[route]},environmentAt:at=>({wall:at,runways:{},winds:{}})};
 const state={version:1,cursor:1000,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId,airportId:1,phase:"Taxi-out",phaseAt:0,readyAt:0,flightKey:key}],records:{[key]:{aircraftId:1,routeId:1,scheduled:0,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:"Awaiting runway crossing",live:true,pose:livePose(path,hold.s),motion:hold,taxi:{points,speedKt:22.5,runwayEnd:"09L"}}}}};
 const a=advanceLiveProgressiveDay(state,2000,ctx);assert.equal(a.records[key].groundPreview.stage,"Runway crossing");assert.equal(towerOwners(a).length,1);
 const end=advanceLiveProgressiveDay(state,180000,ctx),g=end.records[key].groundPreview;
 assert.equal(g.crossingHistory.length,1);assert.ok(g.crossingHistory[0].clearedAt>g.crossingHistory[0].grantedAt);
 assert.equal(g.stage,"Holding point");assert.equal(towerOwners(end).length,0);assert.equal(end.records[key].actual.OFF,undefined);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(advanceLiveProgressiveDay(state,30000,ctx))),180000,ctx),end);
});

import {nextCrossingContact,CROSSING_CONTACT_GAP_M} from "../src/progressiveRunwayCrossing.js";
test("two close runways retain Tower contact but grant each physical runway separately, then Ground",()=>{
 const data={features:[feature("09/27",0),feature("10/28",300),feature("11/29",1000)]},barriers=runwayBarriers(data,o),points=[p(0,-200),p(0,600),p(0,1000),p(100,1000)],path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,barriers,o,"11"),hold={s:limit.distance,end:limit.distance,kind:limit.kind,v:0,complete:true};
 const key="1:0",route={id:1,origin:o,destination:p(50000,0)},ctx={data,profile:{homebase:o,routes:[route]},environmentAt:at=>({wall:at,runways:{},winds:{}})};
 const state={version:1,cursor:1000,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId,airportId:1,phase:"Taxi-out",phaseAt:0,readyAt:0,flightKey:key}],records:{[key]:{aircraftId:1,routeId:1,scheduled:0,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:"Awaiting runway crossing",live:true,pose:livePose(path,hold.s),motion:hold,taxi:{points,speedKt:22.5,runwayEnd:"11"}}}}};
 let current=state,between=null,second=null;
 for(let at=2000;at<=300000;at+=1000){
  current=advanceLiveProgressiveDay(current,at,ctx);
  const g=current.records[key].groundPreview,owners=towerOwners(current);
  if(g.crossingHistory?.length===1&&!g.crossing&&g.crossingContact?.controller==="Tower"&&!between){
   between=current;assert.equal(owners.length,0);assert.equal(g.crossingContact.next.key,"10/28");
   assert.equal(g.crossingHandoffs.length,1);assert.deepEqual(liveRunwayIntrusion(g.pose,modelId,o,barriers),[]);
  }
  if(g.crossing?.plan.key==="10/28"&&!second){second=current;assert.equal(g.crossingHandoffs.length,1);assert.deepEqual(owners.map(x=>x.key),["10/28"]);}
  if(g.crossingHistory?.length===2){assert.equal(g.crossingContact.controller,"Ground");assert.deepEqual(g.crossingHandoffs.map(x=>[x.from,x.to]),[["Ground","Tower"],["Tower","Ground"]]);assert.equal(owners.length,0);assert.deepEqual(liveRunwayIntrusion(g.pose,modelId,o,barriers),[]);break;}
 }
 assert.ok(between&&second);const g=current.records[key].groundPreview;
 assert.equal(g.crossingHistory.length,2);assert.ok(g.crossingHistory[1].grantedAt>=g.crossingHistory[0].clearedAt);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(between)),current.cursor,ctx),current);
 assert.equal(current.records[key].actual.OFF,undefined);
});
test("Tower contact does not span a distant crossing or waive the next clearance",()=>{
 const data={features:[feature("09/27",0),feature("10/28",1000),feature("11/29",1700)]},barriers=runwayBarriers(data,o),path=liveGroundPath([p(0,-200),p(0,1500),p(0,1700),p(100,1700)],modelId,22.5);
 const limit=liveRunwayLimit(path,barriers,o,"11"),first=crossingPlan(path,{s:limit.distance,kind:limit.kind,v:0,complete:true},barriers,o,"11");
 assert.ok(first);assert.equal(first.next.kind,"runway crossing required");assert.ok(first.next.distance-first.end>CROSSING_CONTACT_GAP_M);
 assert.equal(nextCrossingContact(path,first,first.next,barriers,o,"11"),null);
 const second=crossingPlan(path,{s:first.next.distance,kind:first.next.kind,v:0,complete:true},barriers,o,"11");
 assert.ok(second);assert.equal(crossingCanGrant(second,[{id:9,key:second.key,shapes:second.shapes}],[],1,o),false);
});

import {canReserveLanding} from "../src/progressiveLanding.js";
test("separate transverse corridors may share a runway, all non-crossing runway operations still block",()=>{
 const a=crossingPlan(path,hold,barriers,o,"09L");
 const bpath=liveGroundPath([p(600,-200),p(600,200),p(600,450),p(700,450)],modelId,22.5),bhold=liveRunwayLimit(bpath,barriers,o,"09L");
 const b=crossingPlan(bpath,{s:bhold.distance,end:bhold.distance,kind:bhold.kind,v:0,complete:true},barriers,o,"09L");
 assert.ok(a&&b);assert.equal(a.key,b.key);
 const state={records:{a:{aircraftId:1,originId:1,groundPreview:{crossing:{plan:a,grantedAt:0}}}}};
 const owners=towerOwners(state);assert.equal(owners[0].shareableCrossing,true);
 assert.equal(crossingCanGrant(b,owners,[],2,o),true);
 assert.equal(crossingCanGrant(a,owners,[],2,o),false);
 assert.equal(crossingGrantBlocker(a,owners,[],2,o).id,1);
 for(const stage of ["Takeoff","Initial climb","Line-up","Line-up ready","Landing final","Landing roll","Runway exit","Go-around","Awaiting runway exit"]){
  const exclusive={...owners[0],stage,shareableCrossing:false};
  assert.equal(crossingCanGrant(b,[exclusive],[],2,o),false,stage);
 }
 for(const role of ["Departure intersection","Landing exit protection"]){
  assert.equal(crossingCanGrant(b,[{...owners[0],role}],[],2,o),false,role);
 }
 assert.equal(crossingCanGrant(b,[{...owners[0],shapes:[],fullShapes:[]}],[],2,o),false);
 const both=towerOwners({records:{...state.records,b:{aircraftId:2,originId:1,groundPreview:{crossing:{plan:b,grantedAt:0}}}}});
 for(const active of [both,[both[1]]]){
  const runway={key:a.key,ident:"09",shapes:[],lineShapes:[],readyShapes:[]};
  assert.equal(canReserveLanding(runway,3,active,[],o),false);
  assert.equal(towerCanLineUp(runway,active,[],3,o),false);
  assert.equal(towerTakeoffWait(runway,active,[],3,o,0,0),"Preceding runway traffic");
 }
 assert.equal(canReserveLanding({key:a.key,ident:"09",shapes:[]},3,[],[],o),true);
 assert.equal(crossingCanGrant(b,[],[{id:3,modelId,pose:{...p(600,0),heading:90}}],2,o),false);
});
