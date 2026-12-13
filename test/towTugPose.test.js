import test from "node:test";
import assert from "node:assert/strict";
import {liveGroundPath,livePose} from "../src/liveAircraftGround.js";
import {offset} from "../src/runwayPlanning.js";
import {towTugHeading} from "../src/towTugPose.js";
import {departureTugMarker} from "../src/departureTugService.js";
test("regular departure markers reuse immutable geometry, not movement state",()=>{const reverse=[o,p(o,0,100)],g={stage:"Pushback",reverse,speedKt:22.5,motion:{s:0,v:0},startedAt:0},t={id:1,airportId:1,modelId:"a320neo"};const a=departureTugMarker(g,t,0,0),b=departureTugMarker({...g,motion:{s:2,v:1}},t,1000,0);assert.equal(a.towMotion.paths[0],b.towMotion.paths[0]);assert.equal(b.towMotion.s,2);const c=departureTugMarker({...g,reverse:[o,p(o,90,100)]},t,1000,0);assert.notEqual(c.towMotion.paths[0],a.towMotion.paths[0]);});
const o={lat:48.35,lng:11.78},p=(a,h,m)=>offset(a,h,m/1852),delta=(a,b)=>(b-a+540)%360-180;
test("nose trajectory articulates in the correct direction in right and left forward turns",()=>{
 for(const sign of [1,-1]){
  const mid=p(o,0,100),end=p(mid,sign*90,100),path=liveGroundPath([o,mid,end],"a320neo",22.5),curve=path.parts.find(r=>r.p.control);assert.ok(curve);
  const s=(curve.start+curve.end)/2,h=livePose(path,s).heading,t=towTugHeading(path,s,"a320neo");
  assert.ok(sign*delta(h,t)>1);assert.ok(Math.abs(delta(h,t))<=45);
  assert.ok(Math.abs(delta(livePose(path,0).heading,towTugHeading(path,0,"a320neo")))<.1);
  const reverse=liveGroundPath([o,mid,end],"a320neo",22.5,true),r=reverse.parts.find(x=>x.p.control),at=(r.start+r.end)/2;
  const d=delta(livePose(reverse,at).heading,towTugHeading(reverse,at,"a320neo"));assert.ok(Number.isFinite(d)&&Math.abs(d)<=45);
 }
});

import {towEngagement,tugCouplingGeometry,TUG_DOCKING_MS,TUG_SERVICE_WINDOW_MS} from "../src/towTugPose.js";
import {getAircraft} from "../src/aircraft.js";
import {getGroundVehicle} from "../src/groundVehicles.js";
test("service deadlines deterministically drive docking and withdrawal without extra timers",()=>{
 const at=Date.UTC(2026,11,11),until=at+TUG_SERVICE_WINDOW_MS,j={stage:"Coupling tug",until};
 for(const [t,progress] of [[at-1,0],[at,0],[at+TUG_DOCKING_MS/2,.5],[at+TUG_DOCKING_MS,1],[until,1]])assert.equal(towEngagement(j,t),progress);
 assert.equal(towEngagement(JSON.parse(JSON.stringify(j)),at+6000),.5);
 const d={stage:"Disconnecting tug",until};
 assert.equal(towEngagement(d,at),1);assert.equal(towEngagement(d,until-6000),.5);assert.equal(towEngagement(d,until),0);
 assert.equal(towEngagement({stage:"Under tow"},at),1);
 const g=tugCouplingGeometry(getAircraft("a320neo"),getGroundVehicle("tld_tpx_100_e"));
 assert.equal(g.cradle,true);assert.ok(g.hitchM+g.cradleToCenterM<getAircraft("a320neo").lengthM/2);
 assert.equal(tugCouplingGeometry(getAircraft("a350-900"),getGroundVehicle("gs_td400")).cradle,false);
});

test("A320neo TLD coupling anchor retains exposed tractor front at real physical scale",()=>{
 const model=getAircraft("a320neo"),vehicle=getGroundVehicle("tld_tpx_100_e"),g=tugCouplingGeometry(model,vehicle);
 assert.ok(Math.abs(model.lengthM/2-g.hitchM-5.07)<1e-8);
 assert.ok(g.cradleToCenterM<=vehicle.lengthM/2);
 assert.ok(g.hitchM+g.cradleToCenterM+vehicle.lengthM/2-model.lengthM/2>=1);
 assert.ok(g.hitchM+g.cradleToCenterM-vehicle.lengthM/2<model.lengthM/2);
 assert.ok(g.standOffM>g.hitchM+g.cradleToCenterM);
});
