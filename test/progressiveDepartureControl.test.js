import test from "node:test";
import assert from "node:assert/strict";
import {coordinateDepartures,departureConflict,makeCenterHandoff} from "../src/progressiveDepartureControl.js";
import {beginDeparture,stepDeparture} from "../src/progressiveDeparture.js";
import {offset,distance} from "../src/runwayPlanning.js";
const o={lat:48.69,lng:9.22},a=(id,along,alt,speed,extra={})=>({id,modelId:"a320neo",offAt:id*1000,targetAltitudeFt:10000,pose:{...offset(o,90,along),heading:90,groundSpeedKt:speed,altitudeFt:alt,aglFt:alt-1200,airborne:true},...extra});
test("predicted loss uses simultaneous horizontal and vertical criteria",()=>{
 const leader=a(1,4,5000,180),follower=a(2,0,5000,300);
 assert.ok(departureConflict(follower,leader));assert.equal(departureConflict(a(2,0,2500,300),leader),null);
 assert.equal(departureConflict(a(2,0,5000,150),leader),null);
});
test("older OFF has priority; bounded restriction mitigates a predicted catch-up and is deterministic",()=>{
 const lead=a(1,4,5000,180),follow=a(2,0,5000,300);
 const out=coordinateDepartures([follow,lead],1000),cmd=out[1].command;
 assert.equal(out[0].command,null);assert.ok(cmd);assert.ok(cmd.speedIasKt!=null||cmd.levelFt!=null);
 assert.deepEqual(coordinateDepartures([lead,follow],1000),out);
 const resumed=coordinateDepartures(JSON.parse(JSON.stringify([{...follow,command:cmd},lead])),2000);
 assert.ok(resumed[1].command);assert.equal(resumed[1].command.issuedAt,1000);
});
test("fixed Tower climb is never commanded, low Departure cannot be held or slowed",()=>{
 const fixed=a(5,1,2400,160,{fixed:true,climbFpm:2200}),low=a(1,0,2400,155);
 const out=coordinateDepartures([low,fixed],1000);
 assert.equal(out.length,1);assert.equal(out[0].id,1);assert.equal(out[0].command,null);assert.ok(out[0].unresolved);
});
test("level and speed commands alter only continuous motion, never descend or teleport",()=>{
 const f=a(2,0,5200,270),d=beginDeparture(f.pose,f.modelId,0,offset(o,90,100));
 const n=stepDeparture(d,f.pose,f.modelId,1000,{levelFt:5200,speedIasKt:210});
 assert.equal(n.pose.altitudeFt,5200);assert.ok(n.pose.groundSpeedKt<270&&n.pose.groundSpeedKt>=268.5);assert.ok(distance(n.pose,f.pose)>0);
 const resume=stepDeparture(n.departure,n.pose,f.modelId,2000);assert.ok(resume.pose.altitudeFt>5200);
});
test("handoff is a pending immutable pose snapshot, not an invented arrival or active Center",()=>{
 const f=a(2,0,10000,250),departure={...beginDeparture(f.pose,f.modelId,1000,offset(o,90,100)),completionReason:"Initial altitude"};
 const record={routeId:4,actual:{OFF:0}},tail={id:2,modelId:f.modelId,flightKey:"4:0"};
 const handoff=makeCenterHandoff({tail,record,departure,pose:f.pose,at:1000,coordination:{unresolved:true}});
 assert.equal(handoff.status,"Awaiting Center");assert.equal(handoff.actualOff,0);assert.ok(handoff.coordinationUnresolved);
 assert.deepEqual(handoff.pose,f.pose);assert.notEqual(handoff.pose,f.pose);assert.equal(record.actual.ON,undefined);
 assert.throws(()=>makeCenterHandoff({tail,record,departure,pose:f.pose,at:2000}));
});

import {fixedMissedConflicts} from "../src/progressiveDepartureControl.js";
test("missed traffic has fixed priority and heading vector is a continuous departure command",()=>{
 const departure=a(2,0,4100,270,{runwayHeading:90,runwayIdent:"09"});
 const missed=a(1,3.3,4100,200,{fixed:true,missed:true,runwayHeading:90,climbFpm:1800,targetAltitudeFt:5200});
 assert.ok(departureConflict(departure,missed));
 const out=coordinateDepartures([departure,missed],1000);
 assert.equal(out.length,1);assert.equal(out[0].id,2);
 assert.deepEqual(coordinateDepartures([missed,departure],1000),out);
 const d=beginDeparture(departure.pose,departure.modelId,0,offset(o,90,100));
 const n=stepDeparture(d,departure.pose,departure.modelId,1000,{headingDeg:135});
 assert.ok(n.pose.heading>90&&n.pose.heading<=93);assert.equal(n.departure.navigation,"ATC departure vector");assert.ok(distance(n.pose,departure.pose)>0);
 const low=a(3,0,2400,160);
 const early=stepDeparture(beginDeparture(low.pose,low.modelId,0,offset(o,90,100)),low.pose,low.modelId,1000,{headingDeg:135});
 assert.equal(early.pose.heading,90);
 const tower={...departure,fixed:true,fixedTower:true,climbFpm:1800};
 assert.ok(fixedMissedConflicts([tower,missed]).get(2)?.unresolved);
 assert.equal(fixedMissedConflicts([tower]).size,0);
});
test("heading vector can reduce a closing missed-approach prediction without a turn below the floor",()=>{
 const follower=a(2,0,3200,300,{runwayHeading:90,runwayIdent:"09R"});
 const missed=a(1,3.2,3200,180,{fixed:true,missed:true,runwayHeading:90,climbFpm:1800,targetAltitudeFt:5200});
 const straight=departureConflict(follower,missed);
 assert.ok(straight);
 const vector=departureConflict(follower,missed,{headingDeg:150});
 assert.ok(!vector||vector.samples<=straight.samples);
 const out=coordinateDepartures([follower,missed],1000)[0];
 assert.ok(out.conflicts.reduce((n,x)=>n+x.samples,0)<=straight.samples);
 const low={...follower,pose:{...follower.pose,altitudeFt:2400,aglFt:1200}};
 const cmd=coordinateDepartures([low,{...missed,pose:{...missed.pose,altitudeFt:2400,aglFt:1200}}],1000)[0].command;
 assert.equal(cmd?.headingDeg,undefined);
});
