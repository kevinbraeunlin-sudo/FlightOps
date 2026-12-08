import test from "node:test";import assert from "node:assert/strict";
import {readyRunwayQueue,sameMotionPrefix} from "../src/labRunwayQueue.js";
import {buildGroundPlan,withRunwayHold} from "../src/groundMovement.js";
import {departureHoldTimeline} from "../src/groundHoldDiagnostics.js";
import {offset} from "../src/runwayPlanning.js";
const a={lat:48.69,lng:9.22},b=offset(a,90,.32),c=offset(b,180,.12);
const g={version:4,modelId:"a320neo",points:[a,b,c],speedKt:22.5,departure:{mode:"rollout"},dynamicsVersion:1};g.durationMs=buildGroundPlan(g.points,g.speedKt,g.version,g.modelId,g.departure,1).durationMs;
test("FCFS uses actual holding arrival rather than off-block or route number",()=>{const h=withRunwayHold(g,0,.5,120000),f={routeId:9,departure:1000,groundDeparture:h},later={routeId:1,departure:2000,groundDeparture:h};const at=departureHoldTimeline(later)[0].start+1000;assert.deepEqual(readyRunwayQueue([later,f],at).map(q=>q.f.routeId),[9,1]);});
test("shortening active hold preserves prefix; already released flight cannot be rewritten",()=>{const old=withRunwayHold(g,0,.5,120000),short=withRunwayHold(g,0,.5,30000),f={departure:0,groundDeparture:old},h=departureHoldTimeline(f)[0];assert.ok(sameMotionPrefix(old,short,h.start+10000));assert.equal(sameMotionPrefix(old,short,h.start+40000),false);});
