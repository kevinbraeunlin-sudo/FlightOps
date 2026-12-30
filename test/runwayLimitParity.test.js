import test from "node:test";
import assert from "node:assert/strict";
import {offset} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,liveShape,liveRunwayLimit} from "../src/liveAircraftGround.js";
import {referenceRunwayLimit} from "./helpers/runwayLimitReference.js";
const o={lat:48.353802,lng:11.7861},at=(h,m,from=o)=>offset(from,h,m/1852);
const points=[at(270,210),o,at(15,220)];
const barrier=(key,pose,modelId="787-9")=>({key,shape:liveShape(pose,modelId,o)});
test("runway scan preserves exact reference distance and classification for curves, reverse and tug envelopes",()=>{
 for(const modelId of ["a320neo","777-300er","787-9"]){
  for(const reverse of [false,true]){
   const path=liveGroundPath(points,modelId,22.5,reverse),middle=livePose(path,path.length*.63),first=livePose(path,0);
   const own=barrier("08L/26R",middle),foreign=barrier("08R/26L",middle),far=barrier("08L/26R",{...at(0,2000),heading:90}),inside=barrier("08L/26R",first);
   for(const barriers of [[],[far],[own],[foreign],[own,foreign],[foreign,own],[inside,far]]){
    for(const from of [0,11.3,path.length*.5,path.length,-1,NaN])for(const selected of [null,"08L"])for(const tow of [false,true]){
     assert.deepEqual(liveRunwayLimit(path,barriers,o,selected,from,tow),referenceRunwayLimit(path,barriers,o,selected,from,tow));
    }
   }
  }
 }
});
test("same-bin foreign runway cannot be downgraded to ordinary hold, irrespective of barrier order",()=>{
 const path=liveGroundPath([at(270,250),at(90,250)],"777-300er",22.5),pose={...o,heading:0},own=barrier("08L/26R",pose),other=barrier("08R/26L",pose);
 assert.equal(liveRunwayLimit(path,[own],o,"08L").kind,"holding point");
 for(const barriers of [[own,other],[other,own]])assert.equal(liveRunwayLimit(path,barriers,o,"08L").kind,"runway crossing required");
});
