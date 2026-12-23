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

import {xpDepartureCase,xpArrivalCase} from "../src/xpStagingCases.js";
test("mixed staging resolves exact airport, model, stand and direction; rejects missing/ambiguous cases without legacy fallback",()=>{
 const route={origin:{id:42},destination:{id:43}},a={id:"xp-stand/57"},b={id:"xp-stand/58"},c={id:"xp-stand/69"},d={id:"xp-stand/70"};
 const make=(modelId,from,to)=>({departure:{airportId:42,modelId,stand:from},arrival:{airportId:43,modelId,stands:[to]},air:{originId:42,destinationId:43,modelId}});
 const first=make("777-300er",a,c),second=make("787-9",b,d),ctx={data:{airportId:42},xpStagingCases:[first,second],xpStagingDeparture:first.departure};
 assert.equal(xpDepartureCase(ctx,route,"777-300er",a),first);
 assert.equal(xpDepartureCase(ctx,route,"787-9",b),second);
 assert.equal(xpDepartureCase(ctx,route,"777-300er",b),null);
 assert.equal(xpDepartureCase(ctx,{...route,destination:{id:44}},"777-300er",a),null);
 assert.equal(xpDepartureCase({...ctx,xpStagingCases:[first,first]},route,"777-300er",a),null);
 assert.equal(xpDepartureCase({...ctx,xpStagingCases:[]},route,"777-300er",a),null);
 const inbound={...ctx,data:{airportId:43}};
 assert.equal(xpArrivalCase(inbound,c,"777-300er"),first);
 assert.equal(xpArrivalCase(inbound,d,"787-9"),second);
 assert.equal(xpArrivalCase(inbound,c,"787-9"),null);
 assert.equal(xpArrivalCase({...inbound,xpStagingCases:[first,first]},c,"777-300er"),null);
 assert.equal(xpDepartureCase({data:{airportId:42},xpStagingDeparture:first.departure},route,"777-300er",a).departure,first.departure);
});

test("additional exact departure stands do not create an ambiguous inbound scope",()=>{
 const a={id:"xp-stand/57"},b={id:"xp-stand/58"},c={id:"xp-stand/69"};
 const first={departure:{airportId:42,modelId:"787-9",stand:a},arrival:{airportId:43,modelId:"787-9",stands:[c]},air:{originId:42,destinationId:43,modelId:"787-9"}};
 const secondary={...first,departure:{...first.departure,stand:b},arrivalScope:false};
 const ctx={data:{airportId:42},xpStagingCases:[first,secondary]},route={origin:{id:42},destination:{id:43}};
 assert.equal(xpDepartureCase(ctx,route,"787-9",a),first);
 assert.equal(xpDepartureCase(ctx,route,"787-9",b),secondary);
 assert.equal(xpArrivalCase({...ctx,data:{airportId:43}},c,"787-9"),first);
 assert.equal(xpArrivalCase({...ctx,data:{airportId:43},xpStagingCases:[secondary]},c,"787-9"),null);
 assert.equal(xpArrivalCase({...ctx,data:{airportId:43},xpStagingCases:[first,{...secondary,arrivalScope:true}]},c,"787-9"),null);
});

import {TEN_TAIL_MODELS,xpSevenDayLegPlan} from "../src/xpEnduranceScenario.js";
import {xpStagedAircraftSupported} from "../src/xpStagedAircraft.js";
test("seven-day native fleet has ten distinct supported models and 236 dated legs",()=>{
 assert.equal(TEN_TAIL_MODELS.length,10);assert.equal(new Set(TEN_TAIL_MODELS).size,10);
 assert.ok(TEN_TAIL_MODELS.every(xpStagedAircraftSupported));
 const short=xpSevenDayLegPlan(false),long=xpSevenDayLegPlan(true);
 assert.equal(short.reduce((n,r)=>n+r.days.length,0),28);
 assert.equal(long.reduce((n,r)=>n+r.days.length,0),6);
 assert.deepEqual(short.map(r=>r.departure),["05:00","09:00","13:00","17:00"]);
 assert.ok(short.every(r=>r.days.join(",")==="0,1,2,3,4,5,6"));
 assert.deepEqual(long.map(r=>r.days),[[0,2,4],[1,3,5]]);
 assert.equal(8*28+2*6,236);
});
