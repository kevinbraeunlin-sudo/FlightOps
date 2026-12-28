import test from "node:test";import assert from "node:assert/strict";
import {offset,distance} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveShape,liveSweep,createStableSweepScan,liveRunwayLimit,stepLiveGround,GROUND_FOLLOW_GAP_M} from "../src/liveAircraftGround.js";
import {footprintsOverlap} from "../src/aircraftFootprints.js";
const o={lat:48.69,lng:9.22},p=(bearing,m)=>offset(o,bearing,m/1852);
const path=liveGroundPath([p(270,150),p(90,250)],"a320neo",22.5),moving=(id,s=0)=>({id,modelId:"a320neo",path,s,v:0,end:path.length,pose:livePose(path,s),priority:id});
test("live follower stops behind parked aircraft and resumes on physical release without timer",()=>{
 let a=moving(1),b={id:2,modelId:"a320neo",pose:livePose(path,220)},stopped=false;
 for(let i=0;i<80;i++){a=stepLiveGround([a,b],o).find(x=>x.id===1);assert.ok(!footprintsOverlap(liveShape(a.pose,a.modelId,o),liveShape(b.pose,b.modelId,o)));if(a.v<.01&&a.s>50&&a.blocker===2)stopped=true;}
 assert.ok(stopped);assert.ok(a.s<220);const old=a.s;
 for(let i=0;i<30;i++)a=stepLiveGround([a,{...b,pose:livePose(path,390)}],o).find(x=>x.id===1);
 assert.ok(a.s>old+10);
});
test("parallel taxiways remain independent; existing overlaps cannot authorize motion",()=>{
 let a=moving(1),b={id:2,modelId:"a320neo",pose:{...offset(a.pose,0,.06),heading:90}};
 assert.ok(stepLiveGround([a,b],o).find(x=>x.id===1).movedM>0);
 b={...b,pose:{...a.pose}};assert.equal(stepLiveGround([a,b],o).find(x=>x.id===1).movedM,0);
});
test("runway barrier stops outbound before protected pavement and never grants crossing",()=>{
 const r={key:"07/25",shape:liveShape({...p(90,100),heading:0},"a380-800",o)},limit=liveRunwayLimit(path,[r],o,"07");
 assert.equal(limit.kind,"holding point");assert.ok(limit.distance>0&&limit.distance<path.length);
 assert.ok(!liveSweep(path,0,limit.distance,o).some(x=>footprintsOverlap(x,r.shape)));
 assert.equal(liveRunwayLimit(path,[r],o,"08L").kind,"runway crossing required");
 let a={...moving(1),end:limit.distance};
 for(let i=0;i<160&&!a.complete;i++)a=stepLiveGround([a],o)[0];
 assert.ok(a.complete);assert.ok(a.s<=limit.distance+1e-6);assert.ok(a.v<.001);
});
test("deterministic simultaneous crossing arbitration, no overlap or acceleration jump",()=>{
 const cross=liveGroundPath([p(180,150),p(0,250)],"a320neo",22.5);let a=moving(1),b={...moving(2),path:cross,pose:livePose(cross,0)};
 for(let i=0;i<100;i++){const next=stepLiveGround([b,a],o),other=stepLiveGround([a,b],o);assert.deepEqual(next,other);const [x,y]=next;assert.ok(x.v-a.v<=.480001&&a.v-x.v<=.700001);assert.ok(y.v-b.v<=.480001&&b.v-y.v<=.700001);assert.ok(!footprintsOverlap(liveShape(x.pose,x.modelId,o),liveShape(y.pose,y.modelId,o)));a=x;b=y;}
 assert.ok(a.s>150||b.s>150);
});


test("rounded turn sweeps include intermediate aircraft poses, not only endpoints",()=>{
 const a=p(270,100),b=o,c=p(0,100),curve=liveGroundPath([a,b,c],"a320neo",22.5),row=curve.parts.find(x=>x.p.control);
 assert.ok(row);
 const swept=liveSweep(curve,row.start,row.end,o);
 for(let i=0;i<=20;i++){const pose=livePose(curve,row.start+(row.end-row.start)*i/20),shape=liveShape(pose,"a320neo",o);assert.ok(swept.some(x=>footprintsOverlap(x,shape)));}
});
test("terminal stop reaches exact progress without a position jump",()=>{const a=moving(1,path.length-.02),r=stepLiveGround([a],o)[0];assert.equal(r.s,path.length);assert.equal(r.v,0);assert.ok(r.complete);assert.ok(Math.abs(r.movedM-.02)<1e-7);});

import {liveRunwayIntrusion} from "../src/liveAircraftGround.js";
test("actual holding pose independently checked against runway protection",()=>{const barrier={key:"07/25",shape:liveShape({...p(90,100),heading:0},"a380-800",o)},limit=liveRunwayLimit(path,[barrier],o,"07");assert.deepEqual(liveRunwayIntrusion(livePose(path,limit.distance),"a320neo",o,[barrier]),[]);assert.deepEqual(liveRunwayIntrusion(livePose(path,250),"a320neo",o,[barrier]),["07/25"]);});

import {resolveCrossingYields} from "../src/liveAircraftGround.js";
const yieldEdge=(loserId,otherId)=>({loserId,otherId,key:loserId+":"+otherId});
test("local crossing arbitration reverses a discretionary hold rather than closing a three-aircraft cycle",()=>{
 const a=yieldEdge(1,2),b=yieldEdge(2,3),c=yieldEdge(3,1),d=yieldEdge(1,3);
 assert.deepEqual(resolveCrossingYields([[a],[b],[c,d]]),[a,b,d]);
});
test("mandatory braking holds are never dropped to manufacture a cycle-free result",()=>{
 const a=yieldEdge(1,2),b=yieldEdge(2,3),c=yieldEdge(3,1);
 assert.deepEqual(resolveCrossingYields([[a],[b],[c]]),[a,b,c]);
 assert.deepEqual(resolveCrossingYields([[a],[b],[c],[yieldEdge(2,1),a]]),[a,b,c]);
});
test("discretionary priorities remain stable unless they would create a wait cycle",()=>{
 const a=yieldEdge(1,2),b=yieldEdge(2,1),c=yieldEdge(2,3),d=yieldEdge(3,2),e=yieldEdge(3,1),f=yieldEdge(1,3);
 assert.deepEqual(resolveCrossingYields([[a,b],[c,d],[e,f]]),[a,c,f]);
});
test("verified straight pushback crossing yields to forward taxi and resumes when physically clear",()=>{
 const push=liveGroundPath([p(180,180),p(0,220)],"a320neo",22.5,true);
 let a={...moving(1),path:push,end:push.length,pose:livePose(push,0)},b=moving(2),yielded=false;
 for(let i=0;i<320;i++){
  [a,b]=stepLiveGround([b,a],o);
  assert.ok(!footprintsOverlap(liveShape(a.pose,a.modelId,o),liveShape(b.pose,b.modelId,o)));
  if(a.crossingYields.some(h=>h.otherId===2))yielded=true;
  if(a.complete&&b.complete)break;
 }
 assert.ok(yielded);assert.ok(a.s>180);assert.ok(b.s>150);
});
test("three aircraft at a common straight crossing all clear without changing protection envelopes",()=>{
 let fleet=[0,60,120].map((heading,i)=>{
  const path=liveGroundPath([p((heading+180)%360,220),p(heading,280)],"a320neo",22.5);
  return {...moving(i+1),path,end:path.length,pose:livePose(path,0)};
 });
 for(let i=0;i<240;i++){
  const next=stepLiveGround([...fleet].reverse(),o);
  assert.deepEqual(next,stepLiveGround(fleet,o));
  for(let j=0;j<next.length;j++)for(let k=j+1;k<next.length;k++)assert.ok(!footprintsOverlap(liveShape(next[j].pose,next[j].modelId,o),liveShape(next[k].pose,next[k].modelId,o)));
  fleet=next;if(fleet.every(a=>a.complete))break;
 }
 assert.ok(fleet.every(a=>a.s>220),JSON.stringify(fleet.map(a=>[a.id,a.s,a.blocker])));
});

test("four same-direction aircraft keep an operational gap and release in front-to-back order",()=>{
 const road=liveGroundPath([p(270,500),p(90,500)],"a320neo",22.5);
 const make=(id,s,priority)=>({id,modelId:"a320neo",path:road,s,v:0,end:road.length,pose:livePose(road,s),priority});
 const parked={id:99,modelId:"a320neo",pose:livePose(road,700)};
 let fleet=[make(1,440,4),make(2,320,3),make(3,200,2),make(4,80,1)];
 for(let i=0;i<130;i++){
  const result=stepLiveGround([...fleet,parked],o);
  fleet=fleet.map(a=>result.find(x=>x.id===a.id));
  const rows=[parked,...fleet];
  for(let j=1;j<rows.length;j++){
   const a=liveShape(rows[j].pose,rows[j].modelId,o),b=liveShape(rows[j-1].pose,rows[j-1].modelId,o);
   assert.ok(!footprintsOverlap(a,b));
  }
 }
 const lead=fleet[0],leadShape=liveShape(lead.pose,lead.modelId,o),parkShape=liveShape(parked.pose,parked.modelId,o);
 assert.ok(700-lead.s-leadShape.halfLength-parkShape.halfLength>=GROUND_FOLLOW_GAP_M-1);
 assert.ok(fleet.every(a=>a.v<.02));
 assert.ok(fleet[0].blocker===99);
 assert.ok(fleet.slice(1).every((a,i)=>a.blocker===fleet[i].id));
 const old=fleet.map(a=>a.s);
 for(let i=0;i<55;i++){const result=stepLiveGround(fleet,o);fleet=fleet.map(a=>result.find(x=>x.id===a.id));}
 assert.ok(fleet.every((a,i)=>a.s>old[i]+20));
});
test("mixed-size tow follower stops behind widebody, retains full box and resumes after physical release",()=>{
 for(const [followerTow,leaderTow] of [[true,false],[false,true],[true,true]]){
  const road=liveGroundPath([p(270,500),p(90,500)],"a320neo",22.5);
  let a={id:1,modelId:"a320neo",path:road,s:100,v:0,end:road.length,pose:livePose(road,100),priority:1,towAttached:followerTow};
  const leader={id:2,modelId:"a380-800",pose:livePose(road,450),towAttached:leaderTow};
  const leaderBox=liveShape(leader.pose,leader.modelId,o,leaderTow);
  for(let i=0;i<130;i++){
   const prev=a;a=stepLiveGround([leader,a],o).find(x=>x.id===1);
   assert.ok(a.v<=prev.v+road.kin.acceleration+1e-6&&a.v>=Math.max(0,prev.v-road.kin.deceleration)-1e-6);
   assert.ok(!liveSweep(road,prev.s,a.s,o,false,followerTow).some(x=>footprintsOverlap(x,leaderBox)));
  }
  assert.ok(a.v<.02&&a.blocker===2);
  const x=liveShape(a.pose,a.modelId,o,followerTow),y=leaderBox;
  const gap=(y.x-x.x)*x.u.x+(y.y-x.y)*x.u.y-x.halfLength-y.halfLength;
  assert.ok(gap>=GROUND_FOLLOW_GAP_M-1);
  const old=a.s;
  const clear={...leader,pose:livePose(road,850)};
  assert.deepEqual(stepLiveGround(JSON.parse(JSON.stringify([a,clear])),o),stepLiveGround([a,clear],o));
  for(let i=0;i<35;i++){
   const prev=a;a=stepLiveGround([a,clear],o).find(v=>v.id===1);
   assert.ok(a.v<=prev.v+road.kin.acceleration+1e-6&&a.v>=Math.max(0,prev.v-road.kin.deceleration)-1e-6);
  }
  assert.ok(a.s>old+20);
 }
});
test("curve braking sweep uses identical fixed interior boxes for nested intervals",()=>{
 const road=liveGroundPath([p(270,120),o,p(0,120)],"a319-100",22.5);
 const row=road.parts.find(x=>x.p.control);
 assert.ok(row);
 const large=liveSweep(road,row.start,row.end,o,true),small=liveSweep(road,row.start+1,row.end-1,o,true);
 for(const box of small.slice(0,-2))assert.ok(large.some(x=>JSON.stringify(x)===JSON.stringify(box)));
});

test("a future final reservation exempts only its explicitly admitted departure, not actual aircraft protection",()=>{
 const a=moving(1),shape=liveShape(a.pose,a.modelId,o),corridor={id:99,stage:"Landing final",shapes:[shape],admittedIds:[1]};
 assert.ok(stepLiveGround([a],o,[corridor])[0].movedM>0);
 assert.equal(stepLiveGround([{...a,id:2}],o,[corridor])[0].movedM,0);
 const actual={id:99,modelId:"a320neo",pose:{...a.pose}};
 assert.equal(stepLiveGround([a,actual],o,[corridor]).find(x=>x.id===1).movedM,0);
});

import {parkedTowObstruction,TOW_PARKED_CLEARANCE_M} from "../src/liveAircraftGround.js";
test("legacy towing beside parked aircraft uses one 5m combined clearance, not 10m",()=>{
 const a=moving(1),tow={...a,towParkedClearance:true};
 const b={id:2,modelId:"a320neo",parked:true,pose:{...offset(a.pose,0,43/1852),heading:a.pose.heading}};
 const next=(x,y)=>stepLiveGround([x,y],o).find(z=>z.id===1);
 assert.equal(TOW_PARKED_CLEARANCE_M,5);
 assert.equal(next(a,b).movedM,0);
 assert.ok(next(tow,b).movedM>0);
 assert.equal(next(tow,{...b,parked:false}).movedM,0);
 assert.equal(parkedTowObstruction([a.path],[b],o),null);
 const close={...b,pose:{...offset(a.pose,0,39/1852),heading:a.pose.heading}};
 assert.equal(next(tow,close).movedM,0);
 assert.equal(parkedTowObstruction([a.path],[close],o),2);
});

import {arrivalExitGroundCorridors} from "../src/progressiveLiveLab.js";
import {liveStoppingShapes,liveShapesConflict} from "../src/liveAircraftGround.js";
const exitTestOrigin={id:77,lat:48.69,lng:9.22},exitTestData={source:"x-plane-apt.dat",fetchedAt:123},exitTestNow=1000000;
const exitTestPoint=(x,y)=>offset(offset(exitTestOrigin,90,x/1852),0,y/1852);
function exitProtectionFixture(){
 const route=(a,b)=>liveGroundPath([a,b],"a320neo",22.5);
 const dep=route(exitTestPoint(-400,0),exitTestPoint(350,0)),parallel=route(exitTestPoint(-400,250),exitTestPoint(350,250)),arr=route(exitTestPoint(80,-100),exitTestPoint(80,100));
 const mover=(id,path)=>({id,modelId:"a320neo",path,s:0,v:0,end:path.length,pose:livePose(path,0),priority:id});
 const shapes=liveSweep(arr,0,arr.length,exitTestOrigin,true);
 const state={tails:[{id:2,flightKey:"in",modelId:"a320neo"}],records:{in:{destinationId:77,actual:{ON:null},estimatedArrival:exitTestNow+8*60000,arrivalStand:{status:"Reserved",arrivalPlan:{airportId:77,modelId:"a320neo",source:exitTestData.source,sourceFetchedAt:123,runwayEnd:"29",exitGroundShapes:shapes}},groundPreview:{pose:{...exitTestPoint(0,-10000),airborne:true,groundSpeedKt:200},center:{descentStartedAt:exitTestNow-60000,stage:"Descent",remainingNm:6},arrivalIntent:{runway:{ident:"29"}}}}}};
 return {state,shapes,arr,fleet:[mover(1,dep),mover(3,parallel)]};
}
test("imminent native arrival exit holds only conflicting Ground traffic and releases without timer",()=>{
 const {state,shapes,fleet:initial}=exitProtectionFixture();
 let fleet=initial,held=false;
 for(let i=0;i<240;i++){
  const corridors=arrivalExitGroundCorridors(state,exitTestOrigin,exitTestData,fleet,[],exitTestNow+i*1000);
  assert.equal(corridors.length,1);
  assert.deepEqual(corridors[0].admittedIds,[2]);
  const next=stepLiveGround(fleet,exitTestOrigin,corridors);
  assert.deepEqual(next,stepLiveGround([...fleet].reverse(),exitTestOrigin,corridors));
  const a=next.find(x=>x.id===1);
  assert.ok(!liveShapesConflict(liveStoppingShapes(a,exitTestOrigin),shapes));
  held||=a.v<.01&&a.blocker==="arrival-exit:2";
  fleet=next;
 }
 assert.ok(held);
 assert.ok(fleet.find(x=>x.id===3).complete);
 const old=fleet.find(x=>x.id===1).s;
 assert.ok(old>300&&old<fleet.find(x=>x.id===1).end);
 const clear=structuredClone(state);clear.records.in.groundPreview.landing={stage:"Runway clear",exit:{}};clear.records.in.actual.ON=exitTestNow+1000;
 assert.deepEqual(arrivalExitGroundCorridors(clear,exitTestOrigin,exitTestData,fleet,[],exitTestNow),[]);
 for(let i=0;i<30;i++)fleet=stepLiveGround(fleet,exitTestOrigin,[]);
 assert.ok(fleet.find(x=>x.id===1).s>old+10);
});
test("arrival forecast cannot displace an actual occupant, committed Tower grant or stale source",()=>{
 const {state,shapes,arr,fleet}=exitProtectionFixture();
 const check=(s,d,v,o)=>arrivalExitGroundCorridors(s,exitTestOrigin,d,v,o,exitTestNow);
 assert.equal(check(state,exitTestData,fleet,[]).length,1);
 assert.deepEqual(check(state,{...exitTestData,fetchedAt:456},fleet,[]),[]);
 const existing={id:4,modelId:"a320neo",pose:livePose(arr,arr.length/2)};
 assert.deepEqual(check(state,exitTestData,[...fleet,existing],[]),[]);
 assert.deepEqual(check(state,exitTestData,fleet,[{id:4,stage:"Runway crossing",shapes}]),[]);
 const distant=structuredClone(state);distant.records.in.estimatedArrival=exitTestNow+60*60000;distant.records.in.groundPreview.center.remainingNm=180;
 assert.deepEqual(check(distant,exitTestData,fleet,[]),[]);
 const wrongRunway=structuredClone(state);wrongRunway.records.in.groundPreview.arrivalIntent.runway.ident="11";
 assert.deepEqual(check(wrongRunway,exitTestData,fleet,[]),[]);
});

import {taxiJunctionHoldLines,JUNCTION_HOLD_SETBACK_M,JUNCTION_NOSE_GAP_M} from "../src/liveAircraftGround.js";
import {getAircraft} from "../src/aircraft.js";
function namedJunctionFixture(){
 const origin={...o,id:77},points=[o,p(270,260),p(90,260),p(180,260),p(0,260)];
 const f=(id,node,ref,oneway="no")=>({id,kind:"taxiway",ref,oneway,nodeIds:[node,0],geometry:[points[node],points[0]].map(q=>({lat:q.lat,lon:q.lng}))});
 const data={airportId:77,source:"x-plane-apt.dat",fetchedAt:123,features:[f("west",1,"A"),f("east",2,"A"),f("south",3,"B"),f("north",4,"B")]};
 return {origin,data,points};
}
test("fixed simulated junction lines are directed, source scoped and absent from runway approaches",()=>{
 const {origin,data}=namedJunctionFixture(),lines=taxiJunctionHoldLines(data,origin);
 assert.equal(lines.length,4);
 assert.ok(lines.every(h=>Math.abs(Math.hypot(h.line.x-h.junction.x,h.line.y-h.junction.y)-JUNCTION_HOLD_SETBACK_M)<1e-6));
 assert.deepEqual(taxiJunctionHoldLines(data,{...origin,id:88}),[]);
 const oneWay=structuredClone(data);oneWay.features[0].oneway="-1";
 assert.equal(taxiJunctionHoldLines(oneWay,origin).length,3);
 const runway=structuredClone(data);runway.features[0].kind="runway";
 assert.deepEqual(taxiJunctionHoldLines(runway,origin),[]);
});
test("different aircraft noses target the same hold line; no conflict means no hold",()=>{
 const {origin,data,points}=namedJunctionFixture();
 const passingPath=liveGroundPath([points[3],points[4]],"a320neo",22.5);
 const passing={id:1,modelId:"a320neo",path:passingPath,s:115,v:0,end:passingPath.length,pose:livePose(passingPath,115),priority:1};
 const assigned=[];
 for(const modelId of ["a319-100","a380-800"]){
  const path=liveGroundPath([points[1],points[2]],modelId,22.5);
  const a={id:2,modelId,path,s:115,v:0,end:path.length,pose:livePose(path,115),priority:2};
  const only=stepLiveGround([a],origin,[],data)[0];
  assert.deepEqual(only.crossingYields,[]);assert.ok(only.movedM>0);
  const next=stepLiveGround([passing,a],origin,[],data);
  assert.deepEqual(next,stepLiveGround([a,passing],origin,[],data));
  const h=next.find(x=>x.id===2).crossingYields[0];
  assert.ok(h?.holdLine);assert.deepEqual(h.holdLine.crossingRefs,["B"]);
  const noseGap=h.holdLine.lineAt-h.holdAt-getAircraft(modelId).lengthM/2;
  assert.ok(Math.abs(noseGap-JUNCTION_NOSE_GAP_M)<.1);
  assigned.push(h);
 }
 assert.equal(assigned[0].holdLine.id,assigned[1].holdLine.id);
 assert.ok(Math.abs(assigned[0].holdLine.lineAt-assigned[1].holdLine.lineAt)<.01);
 assert.ok(assigned[1].holdAt<assigned[0].holdAt);
});

test("nose-referenced hold comes to a physical stop and resumes after passing traffic clears",()=>{
 const {origin,data,points}=namedJunctionFixture();
 const p0=liveGroundPath([points[3],points[4]],"a320neo",22.5);
 const passingPath={...p0,kin:{...p0.kin,straightKt:2}};
 let passing={id:1,modelId:"a320neo",path:passingPath,s:115,v:0,end:passingPath.length,pose:livePose(passingPath,115),priority:1};
 const modelId="a380-800",path=liveGroundPath([points[1],points[2]],modelId,22.5);
 let waiting={id:2,modelId,path,s:115,v:0,end:path.length,pose:livePose(path,115),priority:2};
 let stopped=false,released=false,hold=null;
 for(let i=0;i<500;i++){
  const fleet=[passing.complete?{id:passing.id,modelId:passing.modelId,pose:passing.pose,priority:1}:passing,waiting];
  const next=stepLiveGround(fleet,origin,[],data);
  if(!passing.complete)passing=next.find(x=>x.id===1);
  waiting=next.find(x=>x.id===2);
  assert.ok(!liveShapesConflict(liveStoppingShapes(waiting,origin),liveStoppingShapes(passing,origin)));
  const h=waiting.crossingYields.find(x=>x.holdLine);
  if(h){hold=h;assert.ok(waiting.s<=h.holdAt+1e-5);if(waiting.v<.02&&Math.abs(waiting.s-h.holdAt)<.2){stopped=true;assert.ok(Math.abs(h.holdLine.lineAt-waiting.s-getAircraft(modelId).lengthM/2-JUNCTION_NOSE_GAP_M)<.25);}}
  else if(stopped&&hold&&waiting.s>hold.holdAt+5){assert.ok(passing.s>=hold.releaseAt-1e-5);released=true;break;}
 }
 assert.ok(stopped);assert.ok(released);
});
test("Tower-controlled movement retains original dynamic safety limits, not named Ground holds",()=>{
 const {origin,data,points}=namedJunctionFixture();
 const mk=(id,modelId,ends)=>{const path=liveGroundPath(ends,modelId,22.5);return {id,modelId,path,s:115,v:0,end:path.length,pose:livePose(path,115),priority:id};};
 const a=mk(1,"a320neo",[points[3],points[4]]),b={...mk(2,"a380-800",[points[1],points[2]]),junctionHoldEligible:false};
 const next=stepLiveGround([a,b],origin,[],data).find(x=>x.id===2);
 assert.ok(next.crossingYields.length>0);assert.ok(next.crossingYields.every(x=>!x.holdLine));
});

import {opposingArrivalTaxiCorridors} from "../src/progressiveOpposingTaxi.js";
function opposingTaxiFixture(){
 const origin={...o,id:77},point=(x,y)=>offset(offset(origin,90,x/1852),0,y/1852);
 const points={1:point(-400,0),2:point(0,0),3:point(260,0),4:point(0,400),5:point(500,0),6:point(-400,-250),7:point(500,-250)};
 const data={airportId:77,source:"x-plane-apt.dat",fetchedAt:123,graph:{nodes:Object.fromEntries(Object.entries(points).map(([id,q])=>[id,{lat:q.lat,lon:q.lng}])),edges:[[1,2],[2,3],[3,5],[2,4],[6,7]].map(([from,to])=>({from,to,kind:"taxiway",oneway:"no"}))}};
 const route=(ids)=>({directedEdges:ids.slice(1).map((id,i)=>ids[i]+":"+id)}),mk=(id,model,ids)=>{const path=liveGroundPath(ids.map(n=>points[n]),model,22.5);return {id,modelId:model,path,s:0,v:0,end:path.length,pose:livePose(path,0),priority:id};};
 const dep=mk(1,"a380-800",[1,2,3,5]),arr=mk(2,"a320neo",[5,3,2,4]),parallel=mk(3,"a319-100",[6,7]);
 const now=1000000,departureRoute=route([1,2,3,5]),arrivalRoute=route([5,3,2,4]);
 const state={tails:[{id:1,modelId:dep.modelId,flightKey:"out"},{id:2,modelId:arr.modelId,flightKey:"in"},{id:3,modelId:parallel.modelId,flightKey:"other"}],records:{out:{destinationId:88,groundPreview:{stage:"Taxi-out",taxi:{route:departureRoute}}},in:{destinationId:77,actual:{ON:null},estimatedArrival:now+5*60000,arrivalStand:{status:"Reserved",arrivalPlan:{airportId:77,modelId:arr.modelId,source:data.source,sourceFetchedAt:123,runwayEnd:"29",taxiPoints:[5,3,2,4].map(n=>points[n]),directedEdges:arrivalRoute.directedEdges}},groundPreview:{pose:{...point(0,-10000),airborne:true,groundSpeedKt:200},center:{remainingNm:6,stage:"Descent"},arrivalIntent:{runway:{ident:"29"}}}},other:{destinationId:99,groundPreview:{stage:"Taxi-out",taxi:{route:route([6,7])}}}}};
 return {origin,data,state,now,dep,arr,parallel,arrivalRoute};
}
test("opposing taxi forecast protects only the reversed shared section and its divergence",()=>{
 const {origin,data,state,now,dep,parallel}=opposingTaxiFixture(),v=[dep,parallel];
 const c=opposingArrivalTaxiCorridors(state,origin,data,v,now);
 assert.equal(c.length,1);assert.deepEqual(c[0].edges,["5:3","3:2"]);assert.deepEqual(c[0].admittedIds,[3]);
 assert.ok(c[0].clearTo>500&&c[0].clearTo<650);
 assert.deepEqual(opposingArrivalTaxiCorridors(state,{...origin,id:88},data,v,now),[]);
 const same=structuredClone(state);same.records.in.arrivalStand.arrivalPlan.directedEdges=["2:3","3:5"];
 assert.deepEqual(opposingArrivalTaxiCorridors(same,origin,data,v,now),[]);
 const already={...dep,s:450,pose:livePose(dep.path,450)};
 assert.deepEqual(opposingArrivalTaxiCorridors(state,origin,data,[already,parallel],now),[]);
 const tower=structuredClone(state);tower.records.out.groundPreview.crossingContact={controller:"Tower"};
 assert.deepEqual(opposingArrivalTaxiCorridors(tower,origin,data,v,now),[]);
});
test("opposing arrival passes a stopped departure at the divergence; both then complete",()=>{
 const {origin,data,state,now,dep,arr,parallel,arrivalRoute}=opposingTaxiFixture();
 let fleet=[dep,parallel],held=false,release=false,parallelReference=parallel;
 for(let i=0;i<130;i++){
  const c=opposingArrivalTaxiCorridors(state,origin,data,fleet,now+i*1000);
  fleet=stepLiveGround(fleet,origin,c);
  parallelReference=stepLiveGround([parallelReference],origin)[0];
  const a=fleet.find(x=>x.id===1);
  held||=a.v<.02&&String(a.blocker).startsWith("opposing-taxi:");
 }
 assert.ok(held);assert.deepEqual(fleet.find(x=>x.id===3),parallelReference);
 const heldAt=fleet.find(x=>x.id===1).s;assert.ok(heldAt>100&&heldAt<400);
 const r=state.records.in;r.actual.ON=now+130000;r.groundPreview={pose:arr.pose,landing:{stage:"Vacated"},taxiIn:{route:arrivalRoute},motion:{s:0}};
 fleet=[fleet.find(x=>x.id===1),arr];
 for(let i=0;i<400;i++){
  const c=opposingArrivalTaxiCorridors(state,origin,data,fleet,now+(130+i)*1000);
  const a=fleet.find(x=>x.id===2);if(c.length)assert.ok(a.s<c[0].clearTo+1e-5);
  const next=stepLiveGround(fleet,origin,c);assert.deepEqual(next,stepLiveGround([...fleet].reverse(),origin,c));
  assert.ok(!liveShapesConflict(liveStoppingShapes(next[0],origin),liveStoppingShapes(next[1],origin)));
  fleet=next;r.groundPreview.motion.s=fleet.find(x=>x.id===2).s;
  if(!c.length&&fleet.find(x=>x.id===1).s>heldAt+5)release=true;
  if(fleet.every(x=>x.complete))break;
 }
 assert.ok(release);assert.ok(fleet.every(x=>x.complete));
});

test("an explicitly verified early departure window suppresses only forecast opposing hold, not actual traffic",()=>{
 const {origin,data,state,now,dep,arr,parallel,arrivalRoute}=opposingTaxiFixture(),v=[dep,parallel];
 assert.equal(opposingArrivalTaxiCorridors(state,origin,data,v,now).length,1);
 assert.deepEqual(opposingArrivalTaxiCorridors(state,origin,data,v,now,new Set(["2:1"])),[]);
 assert.equal(opposingArrivalTaxiCorridors(state,origin,data,v,now,new Set(["2:3"])).length,1);
 assert.equal(opposingArrivalTaxiCorridors(state,origin,data,v,now,new Set(["99:1"])).length,1);
 const r=state.records.in;r.actual.ON=now;r.groundPreview={pose:arr.pose,landing:{stage:"Vacated"},taxiIn:{route:arrivalRoute},motion:{s:0}};
 assert.equal(opposingArrivalTaxiCorridors(state,origin,data,[...v,arr],now,new Set(["2:1"])).length,1);
});

test("per-tick stable curve cache exactly matches uncached motion for mixed models and tow modes",()=>{
 const models=["a320neo","787-9","a380-800"];
 for(const modelId of models)for(const towAttached of [false,true])for(const reverse of [false,true]){
  const road=liveGroundPath([p(270,250),o,p(0,250)],modelId,22.5,reverse,towAttached),curve=road.parts.find(row=>row.p.control);
  assert.ok(curve);
  let a={id:1,modelId,path:road,s:Math.max(0,curve.start-20),v:0,end:road.length,pose:livePose(road,Math.max(0,curve.start-20)),priority:1,towAttached};
  const b={id:2,modelId:"a320neo",pose:livePose(road,curve.end+100),parked:true};
  let moved=0;
  for(let i=0;i<80;i++){
   const input=[a,b],before=JSON.stringify(input),cached=stepLiveGround(input,o),uncached=stepLiveGround(input,o,[],null,false);
   assert.deepEqual(cached,uncached);
   assert.equal(JSON.stringify(input),before);
   const next=cached.find(x=>x.id===1);
   moved+=next.movedM;a=next;
   assert.ok(!footprintsOverlap(liveShape(a.pose,modelId,o,towAttached),liveShape(b.pose,b.modelId,o)));
  }
  assert.ok(moved>0);
 }
});

test("arrival scan reuses only identical curve envelopes, including after nonmonotone queries",()=>{
 for(const modelId of ["a320neo","787-9","a380-800"]){
  const road=liveGroundPath([p(270,150),o,p(0,160),p(45,300)],modelId,22.5);
  assert.ok(road.parts.some(row=>row.p.control));
  for(const tow of [false,true]){
   const scan=createStableSweepScan(road,o,tow);
   const before=JSON.stringify(road);
   for(const [a,b] of [[0,road.length],[10,road.length],[road.length*.5,road.length],[0,30],[road.length,road.length],[0,road.length]])assert.deepEqual(scan(a,b),liveSweep(road,a,b,o,true,tow));
   assert.equal(JSON.stringify(road),before);
  }
 }
});
