import test from "node:test";
import assert from "node:assert/strict";
import {selectMunichDayFleet} from "../src/mainMapMunichDay.js";
import {createAirportDay} from "../src/airportLabScenario.js";
test("main-map Munich day selects exact mixed fleet and preserves complete rotations",()=>{
 const home={id:1,icao:"EDDM",ident:"EDDM",lat:48.35,lng:11.78,elevationFt:1487};
 const scenario=createAirportDay(home,[{le:"08L",he:"26R"},{le:"08R",he:"26L"}],3);
 const before=JSON.stringify(scenario);
 for(const count of [2,20,50,100]){
  const s=selectMunichDayFleet(scenario,count),ids=new Set(s.profile.fleet.map(t=>t.id));
  assert.equal(ids.size,count);assert.ok(s.profile.fleet.some(t=>t.location.id===1));assert.ok(s.profile.fleet.some(t=>t.location.id!==1));
  assert.deepEqual(s.profile.routes,scenario.profile.routes.filter(r=>ids.has(scenario.assignments[r.id])));
  assert.ok(s.profile.routes.some(r=>r.origin.id===1));assert.ok(s.profile.routes.some(r=>r.destination.id===1));
 }
 assert.equal(JSON.stringify(scenario),before);
});

import {continuousMunichSchedule,rewindMunichDay,DAY_START} from "../src/mainMapMunichDay.js";
import {planProgressiveRotations} from "../src/progressiveRotation.js";
import {createMunichTestClock,munichTestTarget,setMunichTestClock,readMunichTestRecipe} from "../src/munichTestClock.js";
test("continuous Munich stress schedule starts at midnight, fills each hour and preserves feasible tail chains",()=>{
 const home={id:1,icao:"EDDM",ident:"EDDM",lat:48.35,lng:11.78,elevationFt:1487};
 const base=createAirportDay(home,[{le:"08L",he:"26R"},{le:"08R",he:"26L"}],3);
 const selected=selectMunichDayFleet(base,100),before=JSON.stringify(selected);
 const s=continuousMunichSchedule(selected);
 assert.equal(s.profile.fleet.length,100);
 assert.ok(s.profile.routes.some(r=>r.origin.id===1&&r.departure==="00:00"));
 for(let h=0;h<24;h++)assert.ok(s.profile.routes.some(r=>Number(r.departure.slice(0,2))===h),"empty scheduled hour "+h);
 assert.equal(JSON.stringify(selected),before);
 const plan=planProgressiveRotations(s.profile,null,DAY_START-6*3600000,DAY_START+86400000,{fixedAssignments:s.assignments});
 assert.equal(plan.rows.length,s.profile.routes.length);
 assert.ok(plan.rows.every(r=>r.aircraftId!=null),JSON.stringify(plan.rows.filter(r=>r.aircraftId==null).slice(0,5)));
});
test("independent test clock retains elapsed suspended time, changes rate without a jump, pauses and seeks within day",()=>{
 const a=createMunichTestClock(1000,10);
 assert.equal(munichTestTarget(a,361000),DAY_START+3600000);
 const b=setMunichTestClock(a,361000,{running:false});
 assert.equal(munichTestTarget(b,999999),DAY_START+3600000);
 const c=setMunichTestClock(b,999999,{delta:-3600000,rate:30,running:true});
 assert.equal(munichTestTarget(c,999999),DAY_START);
 assert.equal(munichTestTarget(c,1000999),DAY_START+30000);
 assert.equal(munichTestTarget(c,999999999),DAY_START+86400000);
 assert.deepEqual(readMunichTestRecipe(JSON.stringify({version:1,owner:"a",count:100,clock:c}),"a"),{count:100,clock:c});
 assert.equal(readMunichTestRecipe(JSON.stringify({version:1,owner:"a",count:100,clock:c}),"b"),null);
});
test("rewind uses last earlier checkpoint, not reversed aircraft motion",()=>{
 const initial={cursor:DAY_START},a={cursor:DAY_START+900000},b={cursor:DAY_START+1800000},s={initial,checkpoints:[a,b],lifecycle:{cursor:DAY_START+2700000}};
 rewindMunichDay(s,DAY_START+1000000);assert.strictEqual(s.lifecycle,a);
 rewindMunichDay(s,DAY_START+1000);assert.strictEqual(s.lifecycle,initial);
});
