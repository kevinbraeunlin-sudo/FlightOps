import test from "node:test";import assert from "node:assert/strict";
import {departureHoldTimeline,departureHoldAt} from "../src/groundHoldDiagnostics.js";
import {buildGroundPlan,withRunwayHold,groundDeparturePosition} from "../src/groundMovement.js";
import {offset,distance} from "../src/runwayPlanning.js";
const a={lat:48.35,lng:11.78},b=offset(a,90,.32),c=offset(b,180,.12);
const base={version:4,modelId:"a320neo",points:[a,b,c],speedKt:22.5,departure:{mode:"rollout"},dynamicsVersion:1};
base.durationMs=buildGroundPlan(base.points,base.speedKt,base.version,base.modelId,base.departure,1).durationMs;
const flight=g=>({departure:Date.UTC(2026,11,7,5),groundDeparture:g,origin:{elevationFt:1000},runwayPlan:{departure:{ident:"07"}}});
test("diagnostics identify exact active hold and countdown, then release at boundary",()=>{
 const g=withRunwayHold(base,0,.5,30000,"junction"),f=flight(g),before=JSON.stringify(f),rows=departureHoldTimeline(f);
 assert.equal(rows.length,1);const h=rows[0];assert.equal(h.kind,"junction");assert.ok(Math.abs(h.waitMs-30000)<.001);
 assert.equal(departureHoldAt(f,h.start-1),null);assert.ok(Math.abs(departureHoldAt(f,h.start+1000).remainingMs-29000)<.001);
 const pos=groundDeparturePosition(f,h.start+1000);assert.equal(pos.phase,"Hold short");assert.equal(pos.groundSpeedKt,0);assert.ok(distance(pos,h)<1e-8);
 assert.equal(departureHoldAt(f,h.end),null);assert.equal(JSON.stringify(f),before);
});
test("multiple holds and saved snapshots reproduce separate reasons; no-hold and unknown flights return empty",()=>{
 const g=withRunwayHold(withRunwayHold(base,0,.25,15000,"junction"),0,.75,45000,"runway"),f=flight(g),rows=departureHoldTimeline(f);
 assert.deepEqual(rows.map(h=>h.kind),["junction","runway"]);assert.ok(rows[0].end<rows[1].start);assert.deepEqual(departureHoldTimeline(JSON.parse(JSON.stringify(f))),rows);
 assert.deepEqual(departureHoldTimeline(flight(base)),[]);assert.equal(departureHoldAt(null,0),null);
});
