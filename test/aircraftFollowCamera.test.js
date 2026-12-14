import test from "node:test";
import assert from "node:assert/strict";
import {aircraftFollowOffset,offlineFollowCamera} from "../src/aircraftFollowCamera.js";
import {viewport} from "../src/mapCamera.js";
test("selected aircraft stays above measured popup in portrait and landscape",()=>{
 for(const [h,popup,top] of [[700,330,85],[844,480,100],[380,190,50],[700,230,85]]){
  const offset=aircraftFollowOffset(h,popup,top),y=h/2-offset;
  assert.ok(y>=top);assert.ok(y<=popup-24);assert.ok(offset>0);
 }
 assert.equal(aircraftFollowOffset(700,undefined),0);
 assert.ok(aircraftFollowOffset(700,230,85)>aircraftFollowOffset(700,400,85));
});
test("offline follow preserves zoom and maps the aircraft to requested screen offset",()=>{
 const pose={lat:48.35,lng:11.78},camera={zoom:16,x:500,y:250},w=390,h=700,offset=140;
 const result=offlineFollowCamera(camera,pose,offset,w,h),v=viewport(result,w,h);
 assert.equal(result.zoom,camera.zoom);
 const x=((pose.lng+180)/360*1000-result.x)/v.scale+w/2,y=((90-pose.lat)/180*500-result.y)/v.scale+h/2;
 assert.ok(Math.abs(x-w/2)<1e-8);assert.ok(Math.abs(y-(h/2-offset))<1e-8);
});

test("follow camera yields during pinch, wheel and animated button zoom, then resumes",async()=>{
 const {createFollowInteraction}=await import("../src/aircraftFollowCamera.js");
 let now=0;const g=createFollowInteraction(()=>now);
 assert.equal(g.canCenter(),true);g.touch(1);assert.equal(g.canCenter(),false);assert.equal(g.canPan(),true);
 g.touch(2);assert.equal(g.canPan(),false);now=1000;assert.equal(g.canCenter(),false);
 g.touch(1);assert.equal(g.canPan(),false);g.touch(0);assert.equal(g.canPan(),true);assert.equal(g.canCenter(),false);
 now+=181;assert.equal(g.canCenter(),true);
 g.manualZoom();g.zoomStart();now+=500;assert.equal(g.canCenter(),false);
 g.zoomEnd();now+=101;assert.equal(g.canCenter(),true);
 g.manualZoom(300);assert.equal(g.canCenter(),false);now+=301;assert.equal(g.canCenter(),true);
 g.touch(2);g.reset();assert.equal(g.canCenter(),true);
});

test("manual zoom increments follow revision even if the final zoom level is unchanged",async()=>{
 const {createFollowInteraction}=await import("../src/aircraftFollowCamera.js");
 const g=createFollowInteraction(()=>0);const initial=g.revision();
 g.touch(1);g.touch(2);assert.ok(g.revision()>initial);
 const pinch=g.revision();g.touch(1);g.touch(0);assert.equal(g.revision(),pinch);
 g.manualZoom();assert.ok(g.revision()>pinch);
});
