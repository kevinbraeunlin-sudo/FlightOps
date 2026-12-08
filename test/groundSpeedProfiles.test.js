import test from "node:test";
import assert from "node:assert/strict";
import {groundCurveSpeed,GROUND_SPEED_PROFILES} from "../src/groundSpeedProfiles.js";
import {AIRBUS_PROFILES} from "../src/airbusProfiles.js";
import {buildGroundPlan} from "../src/groundMovement.js";
import {offset} from "../src/runwayPlanning.js";
const a={lat:48,lng:10},b=offset(a,90,.08),c=offset(b,180,.07),d=offset(c,90,.05),points=[a,b,c,d];
test("all Airbus models have distinct calibrated family caps and narrower curves slow down",()=>{assert.deepEqual(Object.keys(GROUND_SPEED_PROFILES).filter(id=>id.startsWith("a")).sort(),Object.keys(AIRBUS_PROFILES).sort());assert.equal(groundCurveSpeed("a319-100",90,18),14);assert.equal(groundCurveSpeed("a350-900",90,18),9);assert.equal(groundCurveSpeed("a350-1000",90,18),8);assert.ok(groundCurveSpeed("a319-100",90,9)<10);assert.ok(groundCurveSpeed("a350-900",90,9)<7);assert.ok(groundCurveSpeed("a319-100",20,100)>14);assert.throws(()=>groundCurveSpeed("unknown",90,18));});
test("same mapped turn yields faster A319 than A350 and identical start/end geometry",()=>{const small=buildGroundPlan(points,22.5,3,"a319-100"),large=buildGroundPlan(points,22.5,3,"a350-900");assert.ok(small.durationMs<large.durationMs);const cap=p=>p.segments.find(s=>s.p.control&&s.phase==="Taxi-out").p.cap/.514444;assert.ok(cap(small)>13&&cap(small)<=14.01);assert.ok(cap(large)>8&&cap(large)<=9.01);assert.equal(small.segments[0].v0,0);assert.equal(large.segments.at(-1).v1,0);for(const plan of [small,large])for(let i=1;i<plan.segments.length;i++)assert.ok(Math.abs(plan.segments[i].v0-plan.segments[i-1].v1)<1e-8);assert.equal(buildGroundPlan(points,22.5,2,"a319-100").durationMs,buildGroundPlan(points,22.5,2,"a350-900").durationMs);});
