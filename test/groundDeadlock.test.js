import test from "node:test";
import assert from "node:assert/strict";
import {stoppedWaitCycles,recoverySignature} from "../src/groundDeadlock.js";
import {forwardRecoveryAnchor} from "../src/progressiveGround.js";
import {liveGroundPath,livePose,liveShape,recoveryCorridorClear,stepLiveGround} from "../src/liveAircraftGround.js";
import {offset} from "../src/runwayPlanning.js";
const o={lat:48.69,lng:9.22},p=(bearing,m)=>offset(o,bearing,m/1852);
const row=(id,blocker,active=true,stopped=true)=>({id,blocker,active,stopped});
test("ordinary runway queues and moving aircraft are not stopped cycles",()=>{
 assert.deepEqual(stoppedWaitCycles([row(1,2),row(2,3),row(3,null,false)]),[]);
 assert.deepEqual(stoppedWaitCycles([row(1,2),row(2,1,true,false)]),[]);
 assert.deepEqual(stoppedWaitCycles([row(1,1)]),[]);
});
test("detect disjoint cycles exactly once, independent of input order",()=>{
 const rows=[row(7,8),row(8,7),row(5,1),row(1,2),row(2,3),row(3,1),row(9,8)];
 assert.deepEqual(stoppedWaitCycles(rows),[[1,2,3],[7,8]]);
 assert.deepEqual(stoppedWaitCycles(rows.reverse()),[[1,2,3],[7,8]]);
});
const path=liveGroundPath([p(270,150),p(90,250)],"a320neo",22.5);
const aircraft=(id,s)=>({id,modelId:"a320neo",path,s,v:0,end:path.length,pose:livePose(path,s),priority:id});
test("recovery requires a clear forward corridor and respects runway limit",()=>{
 const a=aircraft(1,0),b=aircraft(2,100);
 assert.equal(recoveryCorridorClear(a,[a,b],o,100),false);
 assert.equal(recoveryCorridorClear(a,[a,b],o,10),true);
 assert.equal(recoveryCorridorClear(a,[a],o,path.length+1),false);
 assert.equal(recoveryCorridorClear({...a,end:20},[a],o,21),false);
});
test("recovery corridor includes stationary tractors and protected runway traffic",()=>{
 const a=aircraft(1,0),b={...aircraft(2,100),pose:livePose(path,100),path:undefined};
 // Face the stopped peer towards the recovery aircraft. Its tractor
 // projects into a corridor that the plain aircraft box leaves free.
 const opposing={...b,pose:{...b.pose,heading:(b.pose.heading+180)%360}};
 const clearance=Array.from({length:51},(_,i)=>i+1).find(to=>recoveryCorridorClear(a,[a,opposing],o,to)&&!recoveryCorridorClear(a,[a,{...opposing,towAttached:true}],o,to));
 assert.ok(Number.isFinite(clearance),"extended tractor must reduce the available forward corridor");
 const owner={id:99,stage:"Landing final",shapes:[liveShape(livePose(path,100),"a380-800",o)]};
 assert.equal(recoveryCorridorClear(a,[a],o,100),true);
 assert.equal(recoveryCorridorClear(a,[a],o,100,[owner]),false);
 assert.equal(recoveryCorridorClear(a,[a],o,100,[{...owner,admittedIds:[1]}]),true);
 assert.equal(recoveryCorridorClear(a,[a,opposing],o,100,[{...owner,admittedIds:[1]}]),false);
});
test("physical head-on gridlock does not invent an escape or move through protection",()=>{
 const a=aircraft(1,0),opposite=liveGroundPath([p(90,250),p(270,150)],"a320neo",22.5);
 let fleet=[a,{...aircraft(2,0),path:opposite,end:opposite.length,pose:livePose(opposite,0)}];
 for(let i=0;i<180;i++)fleet=stepLiveGround(fleet,o);
 const snapshot=JSON.parse(JSON.stringify(fleet));
 const next=stepLiveGround(fleet,o);assert.deepEqual(next,stepLiveGround([...snapshot].reverse(),o));
 assert.ok(next.every(v=>v.v<.001&&v.movedM<.001));
 assert.ok(next.every(v=>!v.deadlockRecovery));
});
test("failed retry signature stable across ordering and JSON, changes with position",()=>{
 const a=aircraft(1,0),b=aircraft(2,100),key=recoverySignature([1,2],[a,b]);
 assert.equal(key,recoverySignature([2,1],JSON.parse(JSON.stringify([b,a]))));
 assert.notEqual(key,recoverySignature([1,2],[a,aircraft(2,110)]));
 assert.notEqual(key,recoverySignature([1,2],[a,{...b,towAttached:true}]));
 assert.notEqual(key,recoverySignature([1,2],[a,{...b,parked:true}]));
 assert.notEqual(key,recoverySignature([1,2],[a,{...b,v:1}]));
});
test("forward recovery anchor respects mapped one-way edge and actual position",()=>{
 const a=p(270,100),b=p(90,100),nodes={1:{lat:a.lat,lon:a.lng},2:{lat:b.lat,lon:b.lng}};
 const data={graph:{nodes,edges:[{from:1,to:2,kind:"taxiway",oneway:"yes"}]}};
 const pose={...o,heading:90,groundSpeedKt:0};
 const anchor=forwardRecoveryAnchor(data,["1:2"],pose);
 assert.equal(anchor?.nodeId,2);assert.deepEqual(anchor?.prefix[0],o);assert.ok(anchor.prefixDistanceM>90);
 assert.equal(forwardRecoveryAnchor(data,["2:1"],{...pose,heading:270}),null);
 assert.equal(forwardRecoveryAnchor(data,["1:2"],{...pose,heading:270}),null);
 assert.equal(forwardRecoveryAnchor(data,["1:2"],{...pose,groundSpeedKt:3}),null);
 assert.equal(forwardRecoveryAnchor(data,["1:2"],{...p(0,5),heading:90,groundSpeedKt:0}),null);
});
