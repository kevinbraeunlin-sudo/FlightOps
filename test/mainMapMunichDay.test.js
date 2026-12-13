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
