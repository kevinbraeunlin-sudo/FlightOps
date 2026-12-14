import test from "node:test";
import assert from "node:assert/strict";
import {aircraftFootprint,footprintsOverlap,projectAirportMetres,footprintRadius,protectedFootprintsOverlap,protectedFootprintSetsOverlap} from "../src/aircraftFootprints.js";
import {liveShapesConflict,liveShape,liveGroundPath,livePose,stepLiveGround} from "../src/liveAircraftGround.js";
import {footprintWindowConflict} from "../src/footprintReservations.js";
import {offset} from "../src/runwayPlanning.js";
const origin={lat:48.35,lng:11.78},fp=(x,y,heading)=>aircraftFootprint({x,y,heading,lengthM:37.57,wingspanM:35.8});
test("shared broad phase preserves prior exact overlap results including boundary contacts",()=>{
 const a=fp(0,0,90);
 for(const x of [0,20,47.57,47.5701,100,1000])for(const y of [0,15,45.8,100])for(const h of [0,45,90,135,270]){
  const b=fp(x,y,h),old=(a.x-b.x)**2+(a.y-b.y)**2<=(Math.hypot(a.halfLength,a.halfWidth)+Math.hypot(b.halfLength,b.halfWidth))**2&&footprintsOverlap(a,b);
  assert.equal(protectedFootprintsOverlap(a,b),old);
  assert.equal(protectedFootprintsOverlap(a,b,footprintRadius(a),footprintRadius(b)),old);
  assert.equal(protectedFootprintSetsOverlap([a],[b]),old);
  assert.equal(liveShapesConflict([a],[b]),old);
  assert.equal(!!footprintWindowConflict([{start:0,end:100,shape:a}],0,[{start:0,end:100,shape:b}],0),old);
  assert.equal(footprintWindowConflict([{start:0,end:100,shape:a}],0,[{start:0,end:100,shape:b}],100),null);
 }
});
test("local projection and attached tug footprint retain the original geometry",()=>{
 const pose={...offset(origin,90,20/1852),heading:90},p=projectAirportMetres(pose,origin);
 assert.deepEqual(p,{x:(pose.lng-origin.lng)*111195*Math.cos(origin.lat*Math.PI/180),y:(pose.lat-origin.lat)*111195});
 const normal=liveShape(pose,"a320neo",origin),tow=liveShape(pose,"a320neo",origin,true);
 assert.equal(normal.x,p.x);assert.equal(normal.y,p.y);
 assert.ok(tow.halfLength>normal.halfLength);assert.equal(tow.halfWidth,normal.halfWidth);
});
test("per-tick envelopes are deterministic across input ordering and JSON reload",()=>{
 const path=liveGroundPath([offset(origin,270,240/1852),offset(origin,90,240/1852)],"a320neo",22.5);
 const a={id:1,modelId:"a320neo",path,s:0,v:0,end:path.length,pose:livePose(path,0),priority:1};
 const b={...a,id:2,s:150,pose:livePose(path,150),priority:2};
 const before=JSON.stringify([a,b]),next=stepLiveGround([a,b],origin);
 assert.deepEqual(next,stepLiveGround([b,a],origin));
 assert.deepEqual(next,stepLiveGround(JSON.parse(before),origin));
 assert.equal(JSON.stringify([a,b]),before);
});
