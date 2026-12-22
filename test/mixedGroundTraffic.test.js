import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveShape,liveShapesConflict,stepLiveGround,GROUND_FOLLOW_GAP_M} from "../src/liveAircraftGround.js";
const o={lat:48.69,lng:9.22},p=(h,m)=>offset(o,h,m/1852);
function vehicle(id,modelId,path,s=0,end=path.length,priority=id){
 return {id,modelId,path,s,v:0,end,pose:livePose(path,s),priority};
}
function verifyStep(before,next){
 for(const a of next){
  const old=before.find(x=>x.id===a.id);
  assert.ok(a.s>=old.s-1e-6&&a.s<=a.end+1e-6);
  assert.ok(a.v<=old.v+a.path.kin.acceleration+1e-6&&a.v>=Math.max(0,old.v-a.path.kin.deceleration)-1e-6);
 }
 for(let i=0;i<next.length;i++)for(let j=i+1;j<next.length;j++)assert.ok(!liveShapesConflict([liveShape(next[i].pose,next[i].modelId,o)],[liveShape(next[j].pose,next[j].modelId,o)]),"Protected footprints overlap");
}
test("mixed ordinary taxi queue preserves physical leader order despite reversed priority, and all reach independent stops",()=>{
 const points=[p(270,700),p(90,900)],models=["777-300er","787-9","a320-200"];
 let fleet=models.map((modelId,i)=>{const path=liveGroundPath(points,modelId,22.5);return vehicle(3-i,modelId,path,700-i*230,path.length-i*230,i+3);});
 let simultaneous=false;
 for(let t=0;t<300&&!fleet.every(x=>x.complete);t++){
  const next=stepLiveGround(fleet,o);
  assert.deepEqual(next,stepLiveGround([...fleet].reverse(),o));verifyStep(fleet,next);
  const ordered=next.slice().sort((a,b)=>b.id-a.id);
  for(let i=1;i<ordered.length;i++){
   const lead=ordered[i-1],follow=ordered[i],a=liveShape(lead.pose,lead.modelId,o),b=liveShape(follow.pose,follow.modelId,o);
   assert.ok(lead.s-follow.s-a.halfLength-b.halfLength>=GROUND_FOLLOW_GAP_M-1,"Follower lost physical clearance");
  }
  simultaneous ||= next.filter(a=>a.v>.01).length===3;
  fleet=next;
 }
 assert.ok(simultaneous);assert.ok(fleet.every(x=>x.complete),JSON.stringify(fleet.map(x=>({id:x.id,s:x.s,end:x.end,blocker:x.blocker}))));
});
test("three mixed-size ordinary taxi movements at one crossing arbitrate and finish without overlap",()=>{
 const models=["777-300er","787-9","a320-200"];
 let fleet=models.map((modelId,i)=>{const heading=i*60,path=liveGroundPath([p((heading+180)%360,280),p(heading,350)],modelId,22.5);return vehicle(i+1,modelId,path);});
 let yielded=false,simultaneous=false;
 for(let t=0;t<400&&!fleet.every(a=>a.complete);t++){
  const next=stepLiveGround(fleet,o);assert.deepEqual(next,stepLiveGround([...fleet].reverse(),o));verifyStep(fleet,next);
  yielded ||= next.some(x=>x.crossingYields?.length||x.blocker!=null);simultaneous ||= next.filter(x=>x.v>.01).length>=2;
  if(t===30)assert.deepEqual(stepLiveGround(JSON.parse(JSON.stringify(next)),o),stepLiveGround(next,o));
  fleet=next;
 }
 assert.ok(yielded,"No contention actually exercised");assert.ok(simultaneous);assert.ok(fleet.every(x=>x.complete),JSON.stringify(fleet.map(x=>({id:x.id,s:x.s,end:x.end,blocker:x.blocker}))));
});
