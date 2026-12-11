import test from "node:test";
import assert from "node:assert/strict";
import {getAircraft} from "../src/aircraft.js";
import {displayTugForAircraft,groundVehicleMarker,groundVehicleMarkers,groundVehicleIconSize} from "../src/groundVehicleMap.js";
const base={id:1,modelId:"a320neo",registration:"D-TEST",lat:48.35,lng:11.78,heading:0,phase:"Pushback",airborne:false};
test("ground tug marker uses actual pushback or tow pose, excludes parked, airborne and generic holds",()=>{
 const a=groundVehicleMarker(base);
 assert.equal(a.vehicleId,"tld_tpx_100_e");assert.equal(a.id,"tug:1");assert.ok(a.lat>base.lat);assert.equal(a.lng.toFixed(7),base.lng.toFixed(7));
 const b=groundVehicleMarker({...base,heading:90,lat:48.36});
 assert.equal(b.id,a.id);assert.ok(b.lng>base.lng);assert.equal(b.lat.toFixed(7),"48.3600000");
 for(const phase of ["Parked","Taxi-out","Taxi-in","Holding","Turnaround","Takeoff"])assert.equal(groundVehicleMarker({...base,phase}),null);
 for(const phase of ["Coupling tug","Under tow","Holding","Disconnecting tug"])assert.ok(groundVehicleMarker({...base,phase,groundTowActive:true}));
 assert.equal(groundVehicleMarker({...base,airborne:true}),null);
 assert.equal(groundVehicleMarker({...base,modelId:"unknown"}),null);
 assert.equal(groundVehicleMarker({...base,heading:NaN}),null);
 assert.equal(groundVehicleMarkers([base,{...base,id:2,phase:"Taxi-out"}]).length,1);
});
test("four display classes, scale and heading normalization independent of dispatch",()=>{
 for(const [id,tug] of [["crj-900","schopf_f59"],["a320neo","tld_tpx_100_e"],["a350-900","gs_td400"],["a380-800","jbt_b1200"]])assert.equal(displayTugForAircraft(getAircraft(id))?.id,tug);
 const a=groundVehicleIconSize("schopf_f59",.5,-90),b=groundVehicleIconSize("schopf_f59",.25,270);
 assert.deepEqual(a,{widthPx:3.6,heightPx:7.9,rotationDeg:270});
 assert.equal(b.heightPx,a.heightPx*2);
 assert.equal(groundVehicleIconSize("unknown",1,0),null);
 assert.ok(groundVehicleIconSize("schopf_f59",1000,0,{overview:true}).heightPx>4);
});

test("assigned POE tug uses its saved identity rather than the aircraft-derived marker ID",()=>{
 const a={...base,groundTowActive:true,assignedTug:{id:"GSE:1:tld_tpx_100_e",vehicleId:"tld_tpx_100_e"}};
 assert.equal(groundVehicleMarker(a).id,a.assignedTug.id);assert.equal(groundVehicleMarker(a).assigned,true);
 assert.equal(groundVehicleMarker({...a,phase:"Holding"}).id,a.assignedTug.id);
 assert.equal(groundVehicleMarker({...base,phase:"Taxi-out",assignedTug:a.assignedTug}),null);
});

test("stationary preview only for explicitly selected parked aircraft; no free driving",()=>{
 const a={...base,phase:"Parked",parked:true,tugStandPreview:true};
 const m=groundVehicleMarker(a);assert.ok(m);assert.equal(m.phase,"Stand preview");assert.equal(m.assigned,false);assert.equal(m.heading,0);
 assert.equal(groundVehicleMarker({...a,tugStandPreview:false}),null);
 assert.equal(groundVehicleMarker({...a,phase:"Turnaround"}),null);
 assert.equal(groundVehicleMarker({...a,airborne:true}),null);
});
test("coupled tractor rotates relative to aircraft and keeps its rear hitch at the nose",()=>{
 const a=groundVehicleMarker({...base,phase:"Under tow",towTugHeading:30});
 const b=groundVehicleMarker({...base,phase:"Under tow",towTugHeading:330});
 assert.equal(a.articulationDeg,30);assert.equal(b.articulationDeg,-30);assert.ok(a.lng>base.lng);assert.ok(b.lng<base.lng);
 assert.equal(groundVehicleMarker({...base,towTugHeading:90}).articulationDeg,45);
});

import {distance,offset} from "../src/runwayPlanning.js";
import {getGroundVehicle} from "../src/groundVehicles.js";
test("TLD nose-gear docking moves from stand-off under A320neo nose and withdraws after towing",()=>{
 const a={...base,parked:true,phase:"Parked",tugStandPreview:true};
 const stand=groundVehicleMarker(a),start=groundVehicleMarker({...base,phase:"Coupling tug",towEngagement:0}),middle=groundVehicleMarker({...base,phase:"Coupling tug",towEngagement:.5}),attached=groundVehicleMarker({...base,phase:"Coupling tug",towEngagement:1}),moving=groundVehicleMarker(base);
 assert.equal(stand.lat,start.lat);assert.equal(start.lng,attached.lng);assert.ok(start.lat>middle.lat&&middle.lat>attached.lat);assert.equal(attached.lat,moving.lat);
 const model=getAircraft("a320neo");
 assert.ok(distance(base,attached)*1852<model.lengthM/2);
 assert.ok(distance(base,start)*1852>model.lengthM/2);
 assert.equal(groundVehicleMarker({...base,phase:"Disconnecting tug",towEngagement:0}).lat,start.lat);
 assert.equal(groundVehicleMarker({...base,phase:"Disconnecting tug",towEngagement:1}).lat,attached.lat);
 assert.equal(groundVehicleMarker({...base,phase:"Coupling tug",towEngagement:0,towTugHeading:40}).heading,base.heading);
});

test("A320neo tractor retains visible front and fixed nose gear anchor at cardinal headings",()=>{
 const model=getAircraft("a320neo"),v=getGroundVehicle("tld_tpx_100_e"),m=(p,h,d)=>offset(p,h,d/1852);
 for(const heading of [0,90,180,270]){
  const a={...base,heading,phase:"Under tow",towEngagement:1};
  const t=groundVehicleMarker(a),nose=m(a,heading,model.lengthM/2),tip=m(t,heading,v.lengthM/2);
  assert.ok(Math.abs(distance(nose,tip)*1852-1.18)<.02);
  const gear=m(a,heading,model.lengthM/2-5.07);
  for(const angle of [-45,-20,0,20,45]){
   const articulated=groundVehicleMarker({...a,towTugHeading:heading+angle});
   const anchor=m(articulated,articulated.heading+180,v.lengthM/2-.25);
   assert.ok(distance(anchor,gear)*1852<.02,"Cradle must stay at the gear through turns");
  }
 }
});

import {frameAircraft} from "../src/aircraftMotion.js";
import {groundVehicleTextureSize} from "../src/groundVehicleMap.js";
test("frame work scales with moving aircraft, not parked tug previews",()=>{
 const clock={running:true,towRunning:true},fleet=Array.from({length:100},(_,i)=>({...base,id:i+1,phase:"Parked",parked:true,tugStandPreview:true}));
 fleet[0]={...base,id:1,phase:"Under tow",towMotion:{}};fleet[1]={...base,id:2,motionFlight:{}};
 assert.equal(frameAircraft(fleet,clock,false).length,100);assert.deepEqual(frameAircraft(fleet,clock,true).map(a=>a.id),[1,2]);
 assert.equal(groundVehicleMarkers(frameAircraft(fleet,clock,true)).length,2);
 assert.equal(groundVehicleMarkers(frameAircraft(fleet,clock,false)).length,100);
 assert.equal(frameAircraft(fleet,{running:false,towRunning:false},true).length,0);
});
test("ground vehicle textures stay proportionate and small icons retain exact pixels",()=>{
 assert.deepEqual(groundVehicleTextureSize(140,40),{rotate:true,width:40,height:140});
 assert.deepEqual(groundVehicleTextureSize(2048,1024),{rotate:true,width:256,height:512});
 assert.deepEqual(groundVehicleTextureSize(512,1024),{rotate:false,width:256,height:512});
});
