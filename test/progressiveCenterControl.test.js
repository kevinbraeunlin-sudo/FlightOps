import test from "node:test";
import assert from "node:assert/strict";
import {coordinateCenters,centerConflict} from "../src/progressiveCenterControl.js";
import {beginCenter,stepCenter} from "../src/progressiveCenter.js";
import {offset,distance} from "../src/runwayPlanning.js";
const o={lat:48.69,lng:9.22},destination={...offset(o,90,600),elevationFt:1000};
const a=(id,along,alt=26000,speed=430,heading=90,extra={})=>{
 const pose={...offset(o,90,along),heading,groundSpeedKt:speed,altitudeFt:alt,aglFt:alt-1200,airborne:true};
 const center={...beginCenter({status:"Awaiting Center",at:0,modelId:"a320neo",flightKey:id+":0",routeId:id,actualOff:id*1000,pose,destination},destination,"a320neo",0),stage:"Cruise",cruiseFt:26000,todNm:100,remainingNm:500};
 return {id,offAt:id*1000,modelId:"a320neo",pose,center,...extra};
};
test("five NM and one thousand ft are simultaneous criteria; actual losses cannot be hidden",()=>{
 const lead=a(1,4),f=a(2,0);
 assert.equal(centerConflict(f,lead).actual,true);
 assert.equal(centerConflict(a(2,0,28000,430,90,{fixed:true}),a(1,4,26000,430,90,{fixed:true})),null);
 const out=coordinateCenters([lead,f],0);assert.ok(out.every(x=>x.unresolved&&x.actual));
});
test("head-on prediction selects bounded altitude clearance and retains deterministic priority",()=>{
 const lead=a(1,14,26000,430,270),f=a(2,0);
 assert.ok(centerConflict(f,lead));const out=coordinateCenters([f,lead],0);
 assert.equal(out[0].command,null);assert.ok(out[1].command?.levelFt!=null);
 assert.ok(Math.abs(out[1].command.levelFt-26000)<=2000);
 assert.deepEqual(coordinateCenters([lead,f],0),out);
 const repeat=coordinateCenters([lead,{...f,command:out[1].command}],5000);
 assert.equal(repeat[1].command.issuedAt,0);
});
test("fixed traffic cannot be commanded; a descent cannot be held by stale altitude orders",()=>{
 const fixed=a(3,4,26000,430,90,{fixed:true}),f=a(1,0);
 f.center={...f.center,stage:"Descent",remainingNm:80,todNm:100};
 const result=coordinateCenters([fixed,{...f,command:{levelFt:26000,issuedAt:0}}],5000);
 assert.equal(result.length,1);assert.equal(result[0].id,1);assert.equal(result[0].command?.levelFt,undefined);
 const n=stepCenter(f.center,f.pose,1000,{levelFt:26000,speedIasKt:230});
 assert.equal(n.center.stage,"Descent");assert.ok(n.pose.altitudeFt<f.pose.altitudeFt);
});
test("clearance changes altitude and speed continuously, never position or height instantly",()=>{
 const f=a(2,0),n=stepCenter(f.center,f.pose,1000,{levelFt:28000,speedIasKt:230});
 assert.ok(n.pose.altitudeFt>f.pose.altitudeFt&&n.pose.altitudeFt-f.pose.altitudeFt<40);
 assert.ok(Math.abs(n.pose.groundSpeedKt-f.pose.groundSpeedKt)<=1.5+1e-8);
 assert.ok(distance(n.pose,f.pose)>0);
 const lower=stepCenter(f.center,f.pose,1000,{levelFt:24000});
 assert.ok(lower.pose.altitudeFt<f.pose.altitudeFt&&f.pose.altitudeFt-lower.pose.altitudeFt<=30);
});
