import test from "node:test";
import assert from "node:assert/strict";
import {planningWeek,proposedDuties,knownDuties,planningConflicts} from "../src/flightPlanningCalendar.js";
const now=Date.UTC(2026,11,14,0),range=planningWeek(now),a={id:1,iata:"MUC",zone:"Europe/Berlin"},b={id:2,iata:"HAM",zone:"Europe/Berlin"},tail={id:7,modelId:"a320neo"};
const r={id:1,origin:a,destination:b,flightNumber:"123",days:[0],departure:"09:00",timeBasis:"utc",modelIds:[tail.modelId],blockMinutes:60,enabled:true};
const profile={routes:[r],fleet:[tail]};
test("proposed flight times follow selected weekdays and include turnaround without saving",()=>{
 const [d]=proposedDuties(profile,[r],tail.modelId,range,now);
 assert.equal(d.start,now+9*3600000);assert.equal(d.arrival,d.start+3600000);assert.ok(d.end>d.arrival);
 assert.equal(proposedDuties(profile,[{...r,enabled:false}],tail.modelId,range,now).length,0);
 assert.equal(proposedDuties(profile,[r],tail.modelId,range,now+10*3600000).length,0);
 assert.equal(profile.routes.length,1);
});
test("known overlaps include service and touching intervals do not overlap",()=>{
 const [p]=proposedDuties(profile,[r],tail.modelId,range,now);
 const k={id:"known",start:p.arrival,end:p.end+3600000};
 assert.deepEqual(planningConflicts([p],[k])[0].conflicts,["known"]);
 assert.deepEqual(planningConflicts([p],[{...k,start:p.end}])[0].conflicts,[]);
 assert.equal(planningConflicts([p,{...p,id:"second"}],[])[0].conflicts[0],"second");
});
test("known duties deduplicate forecasts and records and exclude unrelated tails",()=>{
 const f={routeId:1,aircraftId:7,scheduled:now+9*3600000,departure:now+9*3600000,arrival:now+10*3600000,origin:a,destination:b};
 const rows=knownDuties(profile,tail,[f],[f,{...f,aircraftId:8}],range);
 assert.equal(rows.length,1);assert.equal(rows[0].kind,"record");
 assert.equal(knownDuties(profile,tail,[],[f],range,[1]).length,0);
});
