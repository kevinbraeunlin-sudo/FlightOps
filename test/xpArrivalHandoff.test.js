import test from "node:test";
import assert from "node:assert/strict";
import {arrivalHandoffBlockedEdges} from "../src/xplanePoeArrival.js";
test("arrival handoff blocks the wrong incoming direction before shortest-path selection",()=>{
 const data={graph:{nodes:{1:{lat:48,lon:10},2:{lat:47.999,lon:10},3:{lat:48.001,lon:10},4:{lat:48,lon:10.001}},edges:[{kind:"taxiway",from:1,to:2},{kind:"taxiway",from:3,to:1},{kind:"runway",from:4,to:1}]}};
 const before=JSON.stringify(data);
 assert.deepEqual(arrivalHandoffBlockedEdges(data,1,0),["3:1"]);
 assert.deepEqual(arrivalHandoffBlockedEdges(data,1,180),["2:1"]);
 assert.equal(JSON.stringify(data),before);
 assert.throws(()=>arrivalHandoffBlockedEdges(data,99,0));
});
