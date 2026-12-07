import test from "node:test";import assert from "node:assert/strict";
import {landingBrakePlan,arrivalCandidateBetter} from "../src/landingBrake.js";
const v=145*.514444,w=30*.514444,nominal=(v*v-w*w)/5;
test("ten percent brake envelope enables a reachable earlier exit but rejects an impossible one",()=>{
 const normal=landingBrakePlan(nominal,145),early=landingBrakePlan(nominal/1.08,145);
 assert.ok(Math.abs(normal.deceleration-2.5)<1e-8);assert.ok(Math.abs(early.deceleration-2.7)<1e-8);
 assert.equal(landingBrakePlan(nominal/1.11,145),null);
 const late=landingBrakePlan(nominal*2,145);assert.ok(Math.abs(late.deceleration-2.25)<1e-8);assert.ok(late.coastM>0);
 assert.ok(Math.abs(late.brakeM+late.coastM-nominal*2)<1e-8);
});
test("arrival selection minimizes complete rollout + taxi time within equal profile and corridor rank",()=>{
 const early={fixedRank:0,corridorRank:0,exitDistance:.6,score:660},late={...early,exitDistance:1,score:240};
 assert.equal(arrivalCandidateBetter(late,early),true);
 assert.equal(arrivalCandidateBetter(early,late),false);
 assert.equal(arrivalCandidateBetter({...early,fixedRank:85},late),true);
 assert.equal(arrivalCandidateBetter({...late,corridorRank:-1},early),false);
});
