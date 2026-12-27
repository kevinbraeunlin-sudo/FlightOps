import test from "node:test";
import assert from "node:assert/strict";
import {quietCenterGroundWindow,canReuseQuietCenterGround} from "../src/quietCenterGround.js";
const now=120000,step=1000,target=now+3600000;
const fixture=()=>({cursor:now,queue:[],tails:[{id:1,flightKey:"1:0",airportId:null,phase:"Airborne"},{id:2,flightKey:"2:240000",airportId:2,phase:"Parked"}],records:{"1:0":{actual:{OUT:0,OFF:1000},groundPreview:{stage:"Center cruise",center:{stage:"Cruise",lastAt:now},pose:{airborne:true},tower:{stage:"Handoff"},departure:{stage:"Complete"}}},"2:240000":{scheduled:240000,actual:{}}}});
const window=s=>quietCenterGroundWindow(s,target,step);
test("isolated Center cruise with parked aircraft may reuse inactive Ground for at most 60s",()=>{
 const s=fixture(),w=window(s);assert.deepEqual(w,{key:"1:0",until:now+60000});assert.equal(quietCenterGroundWindow(s,now+2000,step).until,now+2000);
 for(let t=now;t<now+60000;t+=step){s.cursor=t;s.records["1:0"].groundPreview.center.lastAt=t;assert.equal(canReuseQuietCenterGround(s,target,step,w),true);}
 s.cursor=now+60000;s.records["1:0"].groundPreview.center.lastAt=s.cursor;assert.equal(canReuseQuietCenterGround(s,target,step,w),false);
});
test("lifecycle events on and between seconds stop before their processing tick",()=>{
 for(const [event,expected] of [[now+1000,null],[now+1001,now+1000],[now+5000,now+4000],[now+5001,now+5000]]){
  const s=fixture();s.queue=[{at:event}];assert.equal(window(s)?.until??null,expected);
 }
 const s=fixture();s.queue=[{at:now+10000},{at:now+3000}];assert.equal(window(s).until,now+2000);
});
test("departure STD boundary is preserved even if not aligned to a second",()=>{
 const s=fixture();s.tails[1].phase="Ready for departure";s.records["2:240000"].scheduled=now+3500;assert.equal(window(s).until,now+4000);
 s.records["2:240000"].scheduled=now;assert.equal(window(s),null);
});
test("all physical motion, extra airborne traffic and unresolved ground state stay on original path",()=>{
 for(const phase of ["Pushback","Taxi-out","Holding point","Line-up","Landing","Taxi-in","Ground movement","Rotation blocked","Airborne"]){const s=fixture();s.tails[1].phase=phase;assert.equal(window(s),null,phase);}
 for(const field of ["Climb","Descent","Complete"]){const s=fixture();s.records["1:0"].groundPreview.center.stage=field;assert.equal(window(s),null);}
 for(const patch of [{stage:"Approach final"},{approach:{}},{landing:{}},{tower:{stage:"Initial climb"}},{departure:{stage:"Climb"}},{pose:{airborne:false}}]){const s=fixture();Object.assign(s.records["1:0"].groundPreview,patch);assert.equal(window(s),null);}
 const s=fixture();s.records["2:240000"].groundPreview={stage:"Blocked"};assert.equal(window(s),null);
});
test("tow, cleanup, ghost, incomplete checkpoints and newly due readiness invalidate reuse",()=>{
 for(const change of [s=>s.groundTows={2:{}},s=>s.ghostQueue=[{}],s=>s.ghostArchive=[{}],s=>s.records["1:0"].ghost={},s=>s.tails[1].arrivalServiceKey="old",s=>delete s.records["2:240000"],s=>s.records["1:0"].actual.ON=now,s=>s.records["1:0"].groundPreview.center.lastAt--,s=>s.queue.push({at:now+step}),s=>s.tails[1].phase="Taxi-out"]){const s=fixture(),w=window(s);change(s);assert.equal(canReuseQuietCenterGround(s,target,step,w),false);}
});
test("a second fully valid cruise aircraft still disables this first increment",()=>{
 const s=fixture();s.tails[1].airportId=null;s.tails[1].phase="Airborne";s.records["2:240000"]=structuredClone(s.records["1:0"]);assert.equal(window(s),null);
});
test("one synthetic quiet hour retains all 3600 second ticks with 60 preparation rounds",()=>{
 const s=fixture(),end=now+3600000;let w=null,prepared=0,skipped=0,ticks=0;
 while(s.cursor<end){
  if(canReuseQuietCenterGround(s,end,step,w))skipped+=2;
  else{prepared+=2;w=quietCenterGroundWindow(s,end,step);if(w&&w.until<s.cursor+2*step)w=null;}
  s.cursor+=step;s.records["1:0"].groundPreview.center.lastAt=s.cursor;ticks++;
 }
 assert.deepEqual({prepared,skipped,ticks},{prepared:120,skipped:7080,ticks:3600});
});
