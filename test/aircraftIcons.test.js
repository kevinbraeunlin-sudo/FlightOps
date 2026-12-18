import test from "node:test";
import assert from "node:assert/strict";
import {AIRCRAFT_ICON_PATHS,aircraftIconPath,aircraftIconSize,airportDetailMagnification,bundledAircraftIcon,resolveAircraftIcon} from "../src/aircraftIcons.js";
test("Legacy 53 icon paths plus 26 variant-specific Airbus and Embraer paths",()=>{assert.equal(AIRCRAFT_ICON_PATHS.size,79);assert.equal(aircraftIconPath("A388"),"aircraft-icons/A388.png");assert.equal(aircraftIconPath("B738"),"aircraft-icons/B738.png");assert.equal(aircraftIconPath("B731"),"aircraft-icons/B731.png");});
test("physical airport scale, readable minimum and heading",()=>{const a=aircraftIconSize("A388",.5,450);assert.equal(a.heightPx,145.14);assert.ok(Math.abs(a.widthPx-159.5)<1e-8);assert.equal(a.rotationDeg,90);assert.equal(aircraftIconSize("A318",1000,-90).heightPx,24);assert.equal(aircraftIconSize("A318",1000,-90).rotationDeg,270);assert.equal(aircraftIconSize("A318",0),null);});

test("airport detail zoom preserves overview and enlarges gate-level symbols",()=>{const options={detailZoom:true};for(const mpp of [1000,20,2,.125,.0625])assert.deepEqual(aircraftIconSize("A318",mpp,0,options),aircraftIconSize("A318",mpp));assert.equal(airportDetailMagnification(.5),1.5);assert.equal(airportDetailMagnification(1),1.25);assert.equal(airportDetailMagnification(.25),1.25);const a=aircraftIconSize("A318",.5,0,options),b=aircraftIconSize("A388",.5,0,options);assert.ok(Math.abs(a.heightPx/aircraftIconSize("A318",.5).heightPx-1.5)<1e-10);assert.ok(Math.abs(b.heightPx/a.heightPx-aircraftIconSize("A388",.5).heightPx/aircraftIconSize("A318",.5).heightPx)<1e-10);let previous=0;for(let i=0;i<100;i++){const mpp=2*2**(-i/16),length=aircraftIconSize("A318",mpp,0,options).heightPx;assert.ok(length>=previous);previous=length;}});

test("ground icon scale preserves real aircraft proportions across zoom levels",()=>{for(const mpp of [12,6,3,.5,.125]){const opts={detailZoom:true,ground:true};const a=aircraftIconSize("A21N",mpp,0,opts),b=aircraftIconSize("A333",mpp,0,opts),c=aircraftIconSize("A388",mpp,0,opts);assert.ok(Math.abs(b.heightPx/a.heightPx-63.66/44.51)<1e-10);assert.ok(Math.abs(b.widthPx/a.widthPx-60.3/35.8)<1e-10);assert.ok(Math.abs(c.widthPx/a.widthPx-79.75/35.8)<1e-10);}assert.ok(Math.abs(aircraftIconSize("A21N",3,0,{ground:true}).heightPx-24)<1e-10);assert.equal(aircraftIconSize("A333",3,0,{ground:false}).heightPx,24);assert.equal(aircraftIconSize("A333",.125,0,{ground:true,detailZoom:true}).heightPx,63.66/.125);});

test("ground aircraft match airport geometry throughout detail zoom without artificial magnification",()=>{for(const mpp of [1.5,1,.75,.5,.375,.25,.125,.0625]){for(const [icao,length,span] of [["A21N",44.51,35.8],["A333",63.66,60.3],["A359",66.8,64.75],["A388",72.57,79.75]]){const a=aircraftIconSize(icao,mpp,0,{ground:true,detailZoom:true});assert.ok(Math.abs(a.heightPx*mpp-length)<1e-8);assert.ok(Math.abs(a.widthPx*mpp-span)<1e-8);assert.deepEqual(a,aircraftIconSize(icao,mpp,0,{ground:true,detailZoom:false}));}}assert.ok(Math.abs(aircraftIconSize("A333",.5,0,{detailZoom:true}).heightPx-63.66/.5*1.5)<1e-8);});

import {readFileSync} from "node:fs";
test("built-in A380 fallback uses physical aspect ratio",()=>{const p=bundledAircraftIcon(aircraftIconPath("A388"));assert.equal(p,"aircraft-icons/A388-v2.svg");assert.equal(bundledAircraftIcon(aircraftIconPath("A333")),null);const svg=readFileSync(new URL("../public/"+p,import.meta.url),"utf8");assert.match(svg,/viewBox="0 0 797\.5 725\.7"/);assert.match(svg,/preserveAspectRatio="none"/);});

test("imported A380 PNG overrides built-in SVG",async()=>{const p=aircraftIconPath("A388"),blob=new Blob(["custom"],{type:"image/png"});assert.equal(await resolveAircraftIcon(p,async key=>{assert.equal(key,p);return blob;},"/FlightOps/",b=>{assert.equal(b,blob);return "blob:custom";}),"blob:custom");});
test("A380 falls back to bundled SVG when import is missing or unreadable",async()=>{const p=aircraftIconPath("A388");for(const read of [async()=>null,async()=>{throw Error("storage");}])assert.equal(await resolveAircraftIcon(p,read,"/FlightOps/"),"/FlightOps/aircraft-icons/A388-v2.svg");});
test("other imported icons retain priority and missing ones keep their original path",async()=>{const p=aircraftIconPath("A333");assert.equal(await resolveAircraftIcon(p,async()=>new Blob(["custom"]),"/",()=> "blob:a333"),"blob:a333");assert.equal(await resolveAircraftIcon(p,async()=>null,"/"),"/"+p);assert.equal(await resolveAircraftIcon(null,()=>{throw Error("must not read");},"/"),"");});
test("both icon renderers use shared source resolver and invalidate on import",()=>{for(const name of ["OnlineMap.tsx","AircraftMapIcon.tsx"]){const code=readFileSync(new URL("../src/"+name,import.meta.url),"utf8");assert.match(code,/resolveAircraftIcon\(path,readLiveryImage,import\.meta\.env\.BASE_URL\)/);assert.match(code,/addEventListener\("flightops-liveries"/);assert.doesNotMatch(code,/bundledAircraftIcon\(path\)/);}});

test("icon scale converges smoothly before touchdown and matches ground at zero AGL",()=>{
 for(const icao of ["A318","A21N","A333","A359","A388"])for(const mpp of [12,3,1,.5,.125]){
  const opts={detailZoom:true},ground=aircraftIconSize(icao,mpp,0,{...opts,ground:true});
  assert.deepEqual(aircraftIconSize(icao,mpp,0,{...opts,aglFt:0}),ground);
  assert.deepEqual(aircraftIconSize(icao,mpp,0,{...opts,aglFt:1000}),aircraftIconSize(icao,mpp,0,opts));
  const near=aircraftIconSize(icao,mpp,0,{...opts,aglFt:1});
  assert.ok(Math.abs(near.heightPx-ground.heightPx)<.01);
  const mid=aircraftIconSize(icao,mpp,0,{...opts,aglFt:500}),air=aircraftIconSize(icao,mpp,0,opts);
  assert.ok(Math.abs(mid.heightPx-(air.heightPx+ground.heightPx)/2)<1e-8);
  assert.deepEqual(aircraftIconSize(icao,mpp,0,{...opts,ground:true,aglFt:500}),ground);
 }
});
test("online and offline renderers forward height above ground",()=>{
 for(const name of ["OnlineMap.tsx","WorldMap.tsx","AircraftMapIcon.tsx"]){
  const code=readFileSync(new URL("../src/"+name,import.meta.url),"utf8");assert.match(code,/aglFt/);
 }
});

import {resolveImportImagePath} from "../src/imageImportPaths.js";
import {performanceProfile} from "../src/flightPerformance.js";
test("all four CRJ icons have canonical import paths, model aliases and physical display geometry",async()=>{
 for(const [icao,model,length,span] of [["CRJ2","200",26.77,21.21],["CRJ7","700",32.3,23.2],["CRJ9","900",36.37,24.85],["CRJX","1000",39.1,26.2]]){
  const path="aircraft-icons/"+icao+".png";
  assert.equal(aircraftIconPath(icao),path);assert.ok(AIRCRAFT_ICON_PATHS.has(path));
  for(const name of [icao+".png","aircraft-icons/"+icao.toLowerCase()+".PNG","CRJ-"+model+".png","CRJ"+model+".png","CRJ_"+model+".png"])assert.equal(resolveImportImagePath(name,"aircraft"),path);
  for(const mpp of [.5,.125,12]){
   const size=aircraftIconSize(icao,mpp,270,{ground:true,detailZoom:true});
   const expected=length*Math.max(24/44.51,1/mpp);
   assert.ok(Math.abs(size.heightPx-expected)<1e-8);
   assert.ok(Math.abs(size.widthPx/size.heightPx-span/length)<1e-8);assert.equal(size.rotationDeg,270);
  }
  assert.equal(await resolveAircraftIcon(path,async key=>{assert.equal(key,path);return new Blob(["png"],{type:"image/png"});},"/FlightOps/",()=> "blob:crj"),"blob:crj");
 }
 assert.equal(resolveImportImagePath("../CRJ9.png","aircraft"),null);
 assert.equal(resolveImportImagePath("CRJ-900.png","livery"),null);
 assert.equal(resolveImportImagePath("CRJ-550.png","aircraft"),null);
 for(const id of ["crj-200","crj-700","crj-1000"])assert.ok(performanceProfile(id));
 assert.ok(performanceProfile("crj-900"));
});

import {opaqueIconBounds} from "../src/aircraftIcons.js";
test("alpha bounds measure the visible CRJ900 silhouette rather than its transparent canvas",()=>{
 const w=12,h=16,rgba=new Uint8ClampedArray(w*h*4);
 for(let y=2;y<14;y++)for(let x=3;x<9;x++)rgba[(y*w+x)*4+3]=255;
 rgba[(2*w+3)*4+3]=1; // preserve antialiased edge pixels
 assert.deepEqual(opaqueIconBounds(rgba,w,h),{x:3,y:2,width:6,height:12});
 assert.equal(opaqueIconBounds(new Uint8ClampedArray(w*h*4),w,h),null);
 assert.equal(opaqueIconBounds(rgba,w+1,h),null);
 const original=aircraftIconSize("CRJ9",.5,90,{ground:true});
 assert.equal(original.heightPx,72.74);
 assert.ok(Math.abs(original.widthPx-49.7)<1e-8);
});
test("non-CRJ900 imported assets keep the original blob and physical scaling",async()=>{
 const blob=new Blob(["custom"],{type:"image/png"});
 for(const icao of ["CRJ2","CRJ7","CRJX","A20N","A388","B738"]){
  const path=aircraftIconPath(icao);
  assert.equal(await resolveAircraftIcon(path,async()=>blob,"/",b=>{assert.equal(b,blob);return "blob:original";}),"blob:original");
 }
});

import {getAircraft,AIRBUS_NEW_IDS} from "../src/aircraft.js";
test("each new Airbus and Embraer icon has its own import path and exact geometry",()=>{const ids=[...AIRBUS_NEW_IDS,"e170","e175","e190","e195","e190-e2","e195-e2","erj-135","erj-140","erj-145","emb-120"];const paths=new Set();for(const id of ids){const m=getAircraft(id),path=aircraftIconPath(m.icao,id);assert.equal(path,"aircraft-icons/"+id+".png");assert.equal(resolveImportImagePath(id.toUpperCase()+".PNG","aircraft"),path);assert.equal(resolveImportImagePath("package/"+m.name.replaceAll(" ","_")+".png","aircraft"),path);paths.add(path);const size=aircraftIconSize(m.icao,.125,90,{modelId:id,ground:true});assert.ok(Math.abs(size.widthPx*.125-m.wingspanM)<1e-8);assert.ok(Math.abs(size.heightPx*.125-m.lengthM)<1e-8);}assert.equal(paths.size,26);assert.equal(aircraftIconPath("A21N"),"aircraft-icons/A21N.png");assert.equal(aircraftIconPath("A21N","a321neo"),"aircraft-icons/A21N.png");assert.equal(resolveImportImagePath("A21N.png","aircraft"),"aircraft-icons/A21N.png");assert.equal(resolveImportImagePath("A30B.png","aircraft"),null);assert.equal(resolveImportImagePath("A342.png","aircraft"),"aircraft-icons/a340-200.png");assert.equal(resolveImportImagePath("A300B4-600R.png","aircraft"),"aircraft-icons/a300-600r.png");});
