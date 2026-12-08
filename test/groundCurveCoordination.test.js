import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveShape,liveSweep,stepLiveGround} from "../src/liveAircraftGround.js";
import {footprintsOverlap} from "../src/aircraftFootprints.js";
const o={lat:48.69,lng:9.22},p=(bearing,m)=>offset(o,bearing,m/1852);
function aircraft(id,model,points,priority=id){
 const path=liveGroundPath(points,model,22.5);
 return {id,modelId:model,path,s:0,v:0,end:path.length,pose:livePose(path,0),priority};
}
function run(a,b,loserId){
 let fleet=[a,b],early=false,released=false,hold=null;
 for(let i=0;i<320;i++){
  const active=fleet.map(v=>v.complete?{id:v.id,modelId:v.modelId,pose:v.pose,priority:v.priority}:v);
  const next=stepLiveGround(active,o);assert.deepEqual(next,stepLiveGround([...active].reverse(),o));
  const advanced=fleet.map(v=>v.complete?v:next.find(x=>x.id===v.id));
  const [x,y]=advanced,[u,v]=fleet;
  assert.ok(!footprintsOverlap(liveShape(x.pose,x.modelId,o),liveShape(y.pose,y.modelId,o)),"pose overlap");
  assert.ok(!liveSweep(x.path,u.s,x.s,o).some(s=>liveSweep(y.path,v.s,y.s,o).some(t=>footprintsOverlap(s,t))),"sweep overlap");
  const loser=advanced.find(v=>v.id===loserId),winner=advanced.find(v=>v.id!==loserId);
  const h=loser.crossingYields?.find(x=>x.kind==="curve/merge");
  if(h){hold=h;early ||= loser.s<h.holdAt-20;assert.ok(loser.s<=h.holdAt+1e-5);assert.deepEqual(stepLiveGround(JSON.parse(JSON.stringify(active)),o),next);}
  else if(hold&&loser.s>hold.holdAt+1){assert.ok(winner.s>=hold.releaseAt-1e-5,"released before clearance");released=true;}
  fleet=advanced;if(fleet.every(v=>v.complete))break;
 }
 assert.ok(early,"predictive curve hold absent");
 assert.ok(released,"no physical release");
 assert.ok(fleet.every(v=>v.complete),JSON.stringify(fleet.map(v=>[v.id,v.s,v.end,v.blocker,v.crossingYields])));
}
test("A320 yields before a curved merge with A380 through traffic and joins after clearance",()=>{
 run(aircraft(1,"a320neo",[p(270,220),o,p(0,340)],2),aircraft(2,"a380-800",[p(180,240),p(0,550)],1),1);
});
test("curved crossing rejects a hold that would obstruct the preferred aircraft's exit",()=>{
 const n=p(0,18),east=offset(n,90,240/1852),west=offset(n,270,260/1852);
 run(aircraft(1,"a320neo",[p(270,240),o,p(0,300)],2),aircraft(2,"a320neo",[east,west],1),2);
});
test("diagonal crossing near a rounded turn yields and resumes with separate exits",()=>{
 run(aircraft(1,"a320neo",[p(270,240),o,p(0,300)],2),aircraft(2,"a320neo",[p(135,260),p(315,300)],1),1);
});
test("same-direction shared turn remains ordinary following, not exclusive curve hold",()=>{
 let a=aircraft(1,"a320neo",[p(270,280),o,p(0,400)]),b=aircraft(2,"a320neo",[p(270,280),o,p(0,400)]);
 b={...b,s:125,pose:livePose(b.path,125),priority:2};
 for(let i=0;i<100;i++){
  const next=stepLiveGround([a,b],o);[a,b]=next;
  assert.ok(next.every(v=>!v.crossingYields.some(h=>h.kind==="curve/merge")));
  assert.ok(!footprintsOverlap(liveShape(a.pose,a.modelId,o),liveShape(b.pose,b.modelId,o)));
  if(b.complete)break;
 }
 assert.ok(a.s>100&&b.s>280);
});
test("independent distant curves do not receive a junction hold",()=>{
 const a=aircraft(1,"a320neo",[p(270,220),o,p(0,340)]);
 const shift=q=>offset(q,90,300/1852);
 const b=aircraft(2,"a320neo",[p(270,220),o,p(0,340)].map(shift));
 const next=stepLiveGround([a,b],o);assert.ok(next.every(v=>v.movedM>0&&v.crossingYields.length===0));
});
