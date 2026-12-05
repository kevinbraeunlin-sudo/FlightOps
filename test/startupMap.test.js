import test from "node:test";
import assert from "node:assert/strict";
import {startupMapView,startupProfileKey} from "../src/startupMap.js";
import {DEFAULT_CAMERA,normalizeCamera,viewport} from "../src/mapCamera.js";
import {DEFAULT_OSM_VIEW} from "../src/osmMap.js";
const muc={lat:48.3538,lng:11.7861},fra={lat:50.0333,lng:8.5706},jfk={lat:40.64,lng:-73.78};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
test("no valid hub uses the existing world view",()=>{assert.deepEqual(startupMapView([null,{lat:99,lng:0}]),{online:DEFAULT_OSM_VIEW,offline:DEFAULT_CAMERA});});
test("one hub opens regional view in portrait and landscape",()=>{for(const [w,h] of [[390,650],[850,350]]){const v=startupMapView([muc],w,h);near(v.online.lat,muc.lat);near(v.online.lng,muc.lng);assert.equal(v.online.zoom,9);assert.equal(v.offline.zoom,16);near(v.offline.x,(muc.lng+180)*1000/360);}});
test("nearby and distant hubs fit a padded online view",()=>{for(const hubs of [[muc,fra],[muc,fra,jfk]])for(const [w,h] of [[390,650],[850,350]]){const {online:v,offline:o}=startupMapView(hubs,w,h),pixel=512*2**v.zoom;const y=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/(2*Math.PI);for(const a of hubs){assert.ok(Math.abs(a.lng-v.lng)/360*pixel<=w/2);assert.ok(Math.abs(y(a.lat)-y(v.lat))*pixel<=h/2);const c=normalizeCamera(o,w,h),b=viewport(c,w,h);assert.ok(Math.abs((a.lng+180)*1000/360-c.x)<=b.width/2+1e-8);assert.ok(Math.abs((90-a.lat)*500/180-c.y)<=b.height/2+1e-8);}}});
test("date line hubs center near 180 rather than Greenwich",()=>{const v=startupMapView([{lat:20,lng:179},{lat:21,lng:-179}]);near(Math.abs(v.online.lng),180);assert.ok(v.online.zoom>4);assert.equal(v.offline.zoom,1);});

test("profile key is stable across ordinary updates but changes on founding or base change",()=>{const p={createdAt:100,homebase:{id:1,...muc},balance:100};assert.equal(startupProfileKey(p),startupProfileKey({...p,balance:50,fleet:[{id:1}]}));assert.notEqual(startupProfileKey(p),startupProfileKey({...p,createdAt:200}));assert.notEqual(startupProfileKey(p),startupProfileKey({...p,homebase:{id:2,...fra}}));assert.notEqual(startupProfileKey(p),startupProfileKey({...p,homebase:null}));assert.equal(startupProfileKey(null),null);});
