import test from 'node:test';
import assert from 'node:assert/strict';
import {recordDeliveryDecision,flightStrip,stripController} from '../src/progressiveFlightStrip.js';
const record=()=>({routeId:1,scheduled:1000,aircraftId:5,number:12,originId:42,destinationId:43,actual:{},flightPlan:{flightKey:'1:1000',status:'Direct',reason:'No variants configured'}});
test('delivery acceptance uses pinned plan and hands same flight to Ground; blocked plan remains Delivery',()=>{
 const r=record();assert.equal(stripController(r), 'Delivery');
 const decision=recordDeliveryDecision(r,1000);assert.equal(decision.status,'accepted');
 assert.equal(recordDeliveryDecision(r,2000).at,1000);
 const strip=flightStrip(r,null,2000);assert.equal(strip.controller,'Ground');assert.equal(strip.flightKey,'1:1000');assert.deepEqual(strip.clearances.map(x=>x.action),['Flight plan','Delivery → Ground']);
 const b=record();b.flightPlan.status='Blocked';recordDeliveryDecision(b,1000);assert.equal(stripController(b),'Delivery');assert.equal(flightStrip(b,null,1000).clearances.length,1);
});
test('two runway clearances stay independent with Tower contact between, actual OUT is not a clearance',()=>{
 const r=record();recordDeliveryDecision(r,1000);r.actual.OUT=2000;r.atcGround={pushback:2000,taxiOut:4000};
 r.groundPreview={stage:'Taxi-out',crossingContact:{controller:'Tower',since:5000,next:{key:'10/28'}},crossingHandoffs:[{from:'Ground',to:'Tower',at:5000}],crossingHistory:[{runway:'09/27',grantedAt:6000,clearedAt:7000}]};
 let s=flightStrip(r,null,8000);assert.equal(s.controller,'Tower');assert.equal(s.clearances.filter(x=>x.type==='clearance').length,1);assert.equal(s.clearances.find(x=>x.action==='OUT').type,'actual');
 r.groundPreview.crossing={plan:{key:'10/28'},grantedAt:9000};s=flightStrip(r,null,9000);assert.equal(s.clearances.filter(x=>x.action==='Cross runway').length,2);
 delete r.groundPreview.crossing;r.groundPreview.crossingHistory.push({runway:'10/28',grantedAt:9000,clearedAt:10000});r.groundPreview.crossingHandoffs.push({from:'Tower',to:'Ground',at:10000});r.groundPreview.crossingContact.controller='Ground';
 assert.equal(stripController(r),'Ground');assert.deepEqual(flightStrip(JSON.parse(JSON.stringify(r)),null,10000),flightStrip(r,null,10000));
});
test('line-up and takeoff separate, airborne controllers and arrival handoff derive actual evidence',()=>{
 const r=record();r.actual={OUT:2000,OFF:5000};r.towerContactAt=3000;
 const g=r.groundPreview={stage:'Initial climb',tower:{grantedAt:3500,rollAt:4500,plan:{ident:'05R'}}};
 assert.equal(stripController(r),'Tower');
 g.departure={startedAt:6000};assert.equal(stripController(r),'Departure');
 g.center={startedAt:8000};assert.equal(stripController(r),'Center');
 g.approach={startedAt:10000};assert.equal(stripController(r),'Approach');
 g.landing={stage:'Final',startedAt:12000,plan:{ident:'11'},clearance:{granted:false,at:13000,reason:'Occupied'}};assert.equal(stripController(r),'Tower');
 let s=flightStrip(r,null,13000);assert.equal(s.clearances.find(x=>x.action==='Landing').type,'withheld');assert.equal(s.clearances.filter(x=>x.type==='clearance').length,2);
 g.landing.clearance={granted:true,at:14000};r.actual.ON=15000;g.landing.stage='Runway clear';g.landing.vacatedAt=16000;
 assert.equal(stripController(r),'Ground');g.taxiIn={};r.actual.IN=18000;assert.equal(stripController(r),'Closed');
 s=flightStrip(r,null,18000);assert.ok(s.clearances.some(x=>x.action==='Tower → Ground'));assert.equal(s.clearances.at(-1).action,'IN');
 // No synthetic Delivery grant for earlier checkpoints.
 assert.ok(!s.clearances.some(x=>x.controller==='Delivery'));
});

test("ordinary taxi and runway holding contact are separate from Tower runway grants",()=>{
 const r=record();r.actual.OUT=2000;r.groundPreview={stage:"Taxi-out",motion:{complete:false}};assert.equal(stripController(r),"Ground");
 r.groundPreview.stage="Holding point";r.groundPreview.motion.complete=true;r.towerContactAt=3000;
 const t={phase:"Holding point"},strip=flightStrip(r,t,3000);
 assert.equal(strip.controller,"Tower");
 assert.ok(strip.clearances.some(x=>x.action==="Ground → Tower"&&x.at===3000));
 assert.ok(!strip.clearances.some(x=>x.action==="Line-up"||x.action==="Takeoff"));
});
