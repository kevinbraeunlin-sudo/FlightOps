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

import {opposingDepartureTaxiCorridors} from "../src/progressiveOpposingTaxi.js";
test("opposing native outbound routes protect the shared lane before entry, release after actual passage and preserve priority under input reversal",()=>{
 const left=p(270,250),right=p(90,250);
 const a0=offset(left,180,300/1852),a1=offset(right,0,300/1852),b0=offset(right,180,300/1852),b1=offset(left,0,300/1852);
 const nodes={1:left,2:right,3:a0,4:a1,5:b0,6:b1};
 const data={source:"x-plane-apt.dat",airportId:42,graph:{nodes:Object.fromEntries(Object.entries(nodes).map(([id,q])=>[id,{lat:q.lat,lon:q.lng}])),edges:[[3,1],[1,2],[2,4],[5,2],[1,6]].map(([from,to])=>({from,to,kind:"taxiway"}))}};
 const airport={...o,id:42};
 const a=vehicle(1,"777-300er",liveGroundPath([a0,left,right,a1],"777-300er",22.5)),b=vehicle(2,"a320-200",liveGroundPath([b0,right,left,b1],"a320-200",22.5));
 const state={tails:[{id:1,flightKey:"a"},{id:2,flightKey:"b"}],records:{a:{groundPreview:{stage:"Taxi-out",taxi:{route:{directedEdges:["3:1","1:2","2:4"]}}}},b:{groundPreview:{stage:"Taxi-out",taxi:{route:{directedEdges:["5:2","2:1","1:6"]}}}}}};
 const protect=vs=>opposingDepartureTaxiCorridors(state,airport,data,vs);
 const grants=protect([a,b]);
 assert.equal(grants.length,1);assert.equal(grants[0].leaderId,1);assert.equal(grants[0].followerId,2);
 assert.deepEqual(protect([b,a]),grants.map(g=>({...g,admittedIds:[...g.admittedIds].reverse()})));
 const past={...a,s:a.end,pose:livePose(a.path,a.end)};
 assert.deepEqual(protect([past,b]),[]);
 assert.deepEqual(opposingDepartureTaxiCorridors(state,airport,{...data,source:"OSM"},[a,b]),[]);
 const committed={...b,s:b.path.length/2,pose:livePose(b.path,b.path.length/2)};
 const preference=protect([a,committed]);assert.equal(preference.length,1);assert.equal(preference[0].leaderId,2);
 const both={...a,s:a.path.length/2,pose:livePose(a.path,a.path.length/2)};
 assert.deepEqual(protect([both,committed]),[]);
 let fleet=[a,b],held=false;
 for(let tick=0;tick<400&&!fleet.every(v=>v.complete);tick++){
  const next=stepLiveGround(fleet,airport,protect(fleet));
  verifyStep(fleet,next);held ||=next.some(v=>typeof v.blocker==="string"&&v.blocker.startsWith("opposing-departure:"));
  fleet=next;
 }
 assert.ok(held);assert.ok(fleet.every(v=>v.complete),JSON.stringify(fleet.map(v=>({id:v.id,s:v.s,end:v.end,blocker:v.blocker}))));
});
