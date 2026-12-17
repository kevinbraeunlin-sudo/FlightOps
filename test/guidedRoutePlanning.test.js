import test from "node:test";import assert from "node:assert/strict";
import {guidedSchedulePairs,saveGuidedWeek,guidedCoverage,assertGuidedAssignments} from "../src/guidedRoutePlanning.js";
import {routeCycle} from "../src/weeklyRoutePatterns.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin} from "../src/cabin.js";
const start=Date.UTC(2026,11,14),D=86400000,M=60000,hub={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"Europe/Berlin"},spoke={id:2,ident:"EDDH",icao:"EDDH",iata:"HAM",name:"Hamburg",lat:53.63,lng:9.99,zone:"Europe/Berlin"};
const p={homebase:hub,operationsMode:"hub",routes:[],fleet:[]};
function row(modelId,departure){const c=routeCycle(p,hub,spoke,getAircraft(modelId));return {modelId,departure,returnDeparture:departure+c.returnOffset*M,ready:departure+c.cycleMinutes*M,outboundBlock:c.out,inboundBlock:c.back};}
test("group exact UTC times and types, create linked pairs, preserve inputs",()=>{const rows=[row("a320neo",start+9*60*M),row("a321neo",start+D+9*60*M),row("a320neo",start+2*D+9*60*M)],profile={...p,fleet:[{modelId:"a320neo"},{modelId:"a321neo"}]},before=JSON.stringify(profile);const pairs=guidedSchedulePairs(profile,hub,spoke,rows);assert.equal(pairs.length,2);assert.deepEqual(pairs[0].route.days,[0,2]);const next=saveGuidedWeek(profile,{confirmed:true,hub,spoke,rows},1,start);assert.equal(next.routes.length,4);assert.equal(next.routes[1].returnOfId,next.routes[0].id);assert.equal(JSON.stringify(profile),before);assert.throws(()=>saveGuidedWeek(next,{confirmed:true,hub,spoke,rows},1,start));});
test("nonoverlapping rotations of one missing type need only one aircraft; queued aircraft not actual",()=>{const rows=[row("a320neo",start+9*60*M),row("a320neo",start+D+9*60*M)],cabin=defaultCabin(getAircraft("a320neo")),proposal={rows,cabins:{a320neo:{planned:cabin,recommended:cabin}}},source={active:false,records:[],tails:[],until:start+7*D,uncertain:false};const before=guidedCoverage(p,source,proposal,hub,start);assert.equal(before.quantity,1);const after=guidedCoverage(p,source,proposal,hub,start,[{modelId:"a320neo"}]);assert.equal(after.quantity,0);assert.equal(after.projected.covered,2);assert.equal(after.ready,false);});

test("first return is not published before the first outbound, and old coverage is protected",()=>{const r=row("a320neo",start+9*60*M),profile={...p,fleet:[{modelId:"a320neo"}]},next=saveGuidedWeek(profile,{confirmed:true,hub,spoke,rows:[r]},1,start);assert.equal(next.routes[1].configuredAt,r.returnDeparture);const prior={routes:[{id:1}]};assert.throws(()=>assertGuidedAssignments(prior,{routes:[{id:1},{id:2}]},[{routeId:1,scheduled:start,aircraftId:null,number:"100"}],[{routeId:1,scheduled:start,aircraftId:5,number:"100"}]));});

import {guidedProposal,guidedServiceModels} from "../src/guidedRoutePlanning.js";
import {routeDailyDemand} from "../src/passengerDemand.js";
test("explicit aircraft and three daily rotations produce 21 exact weekly slots and share directional demand",()=>{
 const plan=guidedProposal(p,hub,spoke,start,{modelId:"a320neo",dailyRotations:3,departureMinute:540});
 assert.equal(plan.rows.length,21);assert.ok(plan.rows.every(r=>r.modelId==="a320neo"));
 assert.equal(new Set(plan.rows.map(r=>r.departure)).size,21);assert.equal(guidedSchedulePairs(p,hub,spoke,plan.rows).length,3);
 for(const day of plan.economy.days){const [from,to]=day.direction==="out"?[hub,spoke]:[spoke,hub];assert.ok(day.booked<=routeDailyDemand(p,from,to,day.at).expected);}
 assert.equal(plan.economy.departures,42);assert.equal(plan.rows.reduce((s,r)=>s+r.standardBooked,0),plan.economy.booked);
});
test("service settings reject invalid frequency, retain selected unprofitable service and validate type range",()=>{
 assert.throws(()=>guidedProposal(p,hub,spoke,start,{dailyRotations:13}),/Invalid daily/);
 assert.equal(guidedProposal(p,hub,spoke,start,{modelId:"missing"}),null);
 const plan=guidedProposal(p,hub,spoke,start,{modelId:"a380-800",dailyRotations:12});assert.equal(plan.rows.length,84);assert.ok(Number.isFinite(plan.economy.net));
 assert.ok(guidedServiceModels(hub,spoke).every(m=>m.marketEligible&&m.role!=="cargo"));
});
