import test from "node:test";import assert from "node:assert/strict";
import {standGesture,standGestureCamera} from "../src/standMapGesture.js";
const rect={left:10,top:20,width:300,height:200},bounds={w:1200,h:400},camera={zoom:2,center:[600,200]};
test("pinch doubles zoom and preserves focal point even with letterboxing",()=>{const from=standGesture([{x:100,y:80},{x:160,y:80}]),to=standGesture([{x:60,y:70},{x:180,y:70}]);const n=standGestureCamera(camera,from,to,rect,bounds);assert.equal(n.zoom,4);assert.deepEqual(n.center,[580,170]);});
test("single pointer pans, zoom clamps and midpoint movement remains continuous",()=>{assert.deepEqual(standGestureCamera(camera,{x:160,y:120,distance:0},{x:170,y:130,distance:0},rect,bounds),{zoom:2,center:[580,180]});assert.equal(standGestureCamera(camera,{x:160,y:120,distance:10},{x:160,y:120,distance:1000},rect,bounds).zoom,32);assert.equal(standGestureCamera(camera,{x:160,y:120,distance:100},{x:160,y:120,distance:1},rect,bounds).zoom,1);});
