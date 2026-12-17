import test from 'node:test';
import assert from 'node:assert/strict';
import {checkXpNativePushback} from '../src/xplaneNativePushbackCheck.js';
const trial={aligned:{samples:[{coordinates:[0,0]},{coordinates:[0,1]}]},taxiOut:{samples:[{coordinates:[0,1]},{coordinates:[0,2]}],networkEndNode:7}};
const native={liveGroundPath:(points,modelId,speed,reverse)=>({points,reverse,length:10}),livePose:(p,s)=>({lat:p.points[0].lat+s/10,lng:0,heading:180}),liveRunwayLimit:(p,b,o,r,s,tow)=>({distance:10,kind:tow?'pushback complete':'runway entry not verified'}),distance:(a,b)=>Math.hypot(a.lat-b.lat,a.lng-b.lng)};
const fixture={stand:{coordinates:[0,0],headingTrue:180},modelId:'a320-200',trial,origin:{},surface:{xy:c=>c,paved:()=>true,runway:()=>false},barriers:[{}],native};
test('local pushback and forward handoff can pass without runway or tower selection',()=>assert.deepEqual(checkXpNativePushback(fixture),{status:'passed',pushbackM:10,taxiJoinM:10,networkSourceNode:7,operational:false}));
test('parked heading and release heading must be continuous',()=>{assert.throws(()=>checkXpNativePushback({...fixture,stand:{...fixture.stand,headingTrue:0}}),/Parked pose/);assert.throws(()=>checkXpNativePushback({...fixture,native:{...native,livePose:(p,s)=>({...native.livePose(p,s),heading:p.reverse?180:0})}}),/handoff mismatch/);});
test('runway protection blocks either phase and includes attached tug during pushback',()=>{for(const reverse of [true,false])assert.throws(()=>checkXpNativePushback({...fixture,native:{...native,liveRunwayLimit:(p,b,o,r,s,tow)=>{assert.equal(tow,p.reverse);return p.reverse===reverse?{distance:2,kind:'runway crossing required'}:native.liveRunwayLimit(p,b,o,r,s,tow);}}}),/Protected runway conflict/);});
test('intermediate off-pavement or runway sample and missing candidate fail',()=>{for(const surface of [{...fixture.surface,paved:c=>c[1]!==.5},{...fixture.surface,runway:c=>c[1]===.5}])assert.throws(()=>checkXpNativePushback({...fixture,surface}),/safe pavement/);assert.throws(()=>checkXpNativePushback({...fixture,trial:{}}),/Missing/);});

import {checkXpNativeStandAccess} from '../src/xplaneNativePushbackCheck.js';
test('remote access is independently sampled without inferring self-taxi permission',()=>{
 const input={...fixture,anchor:{lat:1,lng:0},direction:'departure',candidate:{direction:'departure',samples:trial.aligned.samples,networkSourceNode:7}};
 assert.deepEqual(checkXpNativeStandAccess(input),{status:'sampled',distanceM:10,networkSourceNode:7,procedureVerified:false,operational:false});
 assert.throws(()=>checkXpNativeStandAccess({...input,direction:'arrival'}),/independent/);
 assert.throws(()=>checkXpNativeStandAccess({...input,anchor:{lat:9,lng:0}}),/anchor mismatch/);
});
