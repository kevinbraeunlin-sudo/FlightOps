import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance} from "../src/runwayPlanning.js";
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
 const e=planProgressiveExit(data,o,barriers,landing,pose,[],[],1);assert.ok(e);assert.equal(e.node,2);assert.ok(e.entrySpeedKt<=30&&e.entrySpeedKt>=15);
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
