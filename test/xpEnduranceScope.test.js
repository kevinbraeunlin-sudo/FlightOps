import test from "node:test";
import assert from "node:assert/strict";
import {xpEnduranceLegPlan} from "../src/xpEnduranceScenario.js";
import {xpStagingRouteSupported} from "../src/xplanePoeGround.js";
test("original short-haul fixture remains eight dated legs",()=>{
 const plan=xpEnduranceLegPlan();
 assert.deepEqual(plan.map(r=>r.departure),["05:00","09:00","13:00","17:00"]);
 assert.deepEqual(plan.map(r=>r.reverse),[false,true,false,true]);
 assert.ok(plan.every(r=>r.blockMinutes===95&&r.days.join(",")==="0,1"));
});
test("Munich fixture has a 48h single round trip with distinct days",()=>{
 const plan=xpEnduranceLegPlan("EDDM");
 assert.deepEqual(plan,[{departure:"05:00",days:[0],reverse:false,blockMinutes:840},{departure:"05:00",days:[1],reverse:true,blockMinutes:840}]);
 assert.throws(()=>xpEnduranceLegPlan("EDDF"));
});
test("only explicit isolated X-Plane test route scopes are enabled",()=>{
 assert.ok(xpStagingRouteSupported("MMMX","MMMY",false));
 assert.ok(xpStagingRouteSupported("MMMY","MMMX",true));
 assert.equal(xpStagingRouteSupported("MMMY","MMMX",false),false);
 for(const [a,b] of [["MMMX","EDDM"],["EDDM","MMMX"]]){
  assert.equal(xpStagingRouteSupported(a,b,false),false);
  assert.equal(xpStagingRouteSupported(a,b,true),true);
 }
 assert.equal(xpStagingRouteSupported("EDDM","MMMY",true),false);
 assert.equal(xpStagingRouteSupported("MMMX","EDDF",true),false);
});
