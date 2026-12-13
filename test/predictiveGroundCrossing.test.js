import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveShape,liveSweep,stepLiveGround} from "../src/liveAircraftGround.js";
import {footprintsOverlap} from "../src/aircraftFootprints.js";
const o={lat:48.69,lng:9.22}, p=(bearing,m)=>offset(o,bearing,m/1852);
function aircraft(id,model,points,priority,initialSpeed=0) {
  const path=liveGroundPath(points,model,20);
  return {id,modelId:model,path,s:0,v:initialSpeed,end:path.length,pose:livePose(path,0,initialSpeed),priority};
}
function runCrossing(aPriority,bPriority,aSpeed=0,bSpeed=0,split=false,expectHold=true,aStart=250,bStart=250,towAttached=false) {
  let a=aircraft(1,"a320neo",split?[p(270,aStart),p(270,100),p(90,100),p(90,250)]:[p(270,aStart),p(90,250)],aPriority,aSpeed);
  let b=aircraft(2,"a380-800",[p(0,bStart),p(180,250)],bPriority,bSpeed);
  if(towAttached)a={...a,towAttached:true};
  const loser=aPriority<bPriority?2:1, winner=loser===1?2:1;
  let early=false,held=false,released=false,holdAt=null,releaseAt=null,checkpoint=false;
  for(let i=0;i<240;i++) {
    const previous=[a,b],active=previous.map(v=>v.complete?{id:v.id,modelId:v.modelId,pose:v.pose,priority:v.priority,towAttached:v.towAttached}:v);
    const next=stepLiveGround(active,o), reversed=stepLiveGround([...active].reverse(),o);
    assert.deepEqual(next,reversed);
    const advanced=previous.map(v=>v.complete?v:next.find(x=>x.id===v.id));
    const [x,y]=advanced, l=advanced.find(v=>v.id===loser), w=advanced.find(v=>v.id===winner);
    assert.ok(!footprintsOverlap(liveShape(x.pose,x.modelId,o,x.towAttached),liveShape(y.pose,y.modelId,o,y.towAttached)),"pose overlap");
    const aSwept=liveSweep(x.path,a.s,x.s,o,false,x.towAttached), bSwept=liveSweep(y.path,b.s,y.s,o,false,y.towAttached);
    assert.ok(!aSwept.some(u=>bSwept.some(v=>footprintsOverlap(u,v))),"swept overlap");
    const grant=l.crossingYields?.find(h=>h.otherId===winner);
    if(grant){
      holdAt=grant.holdAt;releaseAt=grant.releaseAt;
      if(l.s<holdAt-25)early=true;
      assert.ok(l.s<=holdAt+1e-5,"loser entered protected crossing");
      if(l.v<.02&&holdAt-l.s<1)held=true;
      if(!checkpoint){assert.deepEqual(stepLiveGround(JSON.parse(JSON.stringify(active)),o),next);checkpoint=true;}
    } else if(holdAt!==null && l.s>holdAt+1) {
      assert.ok(w.s>=releaseAt-1e-5,"released before wing/tail corridor cleared");
      released=true;
    }
    a=x;b=y;
    if(a.complete&&b.complete)break;
  }
  assert.ok(early,"decision made before hold");
  if(expectHold)assert.ok(held,"aircraft stopped at protected boundary");
  assert.ok(released,"automatic physical release");
  assert.ok(checkpoint,"yield checkpoint replay checked");
  assert.ok(a.complete&&b.complete,"both traversed");
}
test("A320 yields before A380 wing corridor and resumes only after clearance",()=>runCrossing(2,1));
test("A380 yields to A320 from valid stationary starts, split straight graph",()=>runCrossing(1,2,0,0,true,true,300,180));
test("reversed precedence and unequal valid initial speeds",()=>runCrossing(1,2,2,4,true,false));
test("attached tractor yields before full widebody crossing corridor and resumes after physical clearance",()=>runCrossing(2,1,0,0,false,true,250,250,true));
test("independent parallel taxiways do not receive crossing grants",()=>{
 const a=aircraft(1,"a320neo",[p(270,250),p(90,250)],1);
 const north=offset(p(270,250),0,150/1852),east=offset(p(90,250),0,150/1852);
 const b=aircraft(2,"a380-800",[north,east],2);
 const result=stepLiveGround([a,b],o);
 assert.ok(result.every(v=>v.movedM>0&&v.crossingYields.length===0));
});
