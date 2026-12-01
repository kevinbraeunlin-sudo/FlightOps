import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_CAMERA,viewport,normalizeCamera,panCamera,zoomCamera,gesture} from "../src/mapCamera.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
test("world fits both portrait and landscape",()=>{for(const [w,h] of [[390,650],[850,350]]){const v=viewport(DEFAULT_CAMERA,w,h);assert.ok(v.width>=1000-1e-8);assert.ok(v.height>=500-1e-8);}});
test("zoom is limited and never exposes invalid camera positions",()=>{const a=normalizeCamera({zoom:99,x:-100,y:900},500,300);assert.equal(a.zoom,16);assert.ok(a.x>0&&a.y<500);assert.equal(normalizeCamera({zoom:0,x:0,y:0},500,300).zoom,1);});
test("pan follows drag and clamps at world boundaries",()=>{const c={x:500,y:250,zoom:4};const a=panCamera(c,50,-20,500,250);close(a.x,475);close(a.y,260);const b=panCamera(c,99999,0,500,250);close(b.x,125);});
test("zoom keeps the geographic point under the finger",()=>{const c={x:500,y:250,zoom:2},p={x:300,y:160};const a=zoomCamera(c,4,p,p,500,250);const v1=viewport(c,500,250),v2=viewport(a,500,250);close(c.x+50*v1.scale,a.x+50*v2.scale);close(c.y+35*v1.scale,a.y+35*v2.scale);});
test("pinch midpoint and distance",()=>{const p=gesture([{x:0,y:0},{x:6,y:8}]);assert.equal(p.x,3);assert.equal(p.y,4);assert.equal(p.distance,10);assert.equal(gesture([]),null);});
