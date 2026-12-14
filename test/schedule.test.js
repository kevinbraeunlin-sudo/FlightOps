import test from "node:test";
import assert from "node:assert/strict";
import {distanceNm,validateSchedule,validateSchedules,saveSchedule,removeSchedule,scheduleMetrics,localDepartureUtc,nextOccurrence,activeNetwork,routeSegments,networkGeoJSON,continuationDraft,validateReturnTiming,rotationTypeTimings,routeTurnaroundMinutes} from "../src/schedule.js";
import {createState,transition} from "../src/clock.js";
import {validateState,makeExport,readExport} from "../src/storage.js";
const a={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.3538,lng:11.7861,zone:"Europe/Berlin"},b={id:2,ident:"KJFK",icao:"KJFK",iata:"JFK",name:"New York",lat:40.6413,lng:-73.7781,zone:"America/New_York"};
const raw={id:1,origin:a,destination:b,flightNumber:"001",departure:"09:00",days:[0,2,4],modelIds:["a350-900"],blockMinutes:null,enabled:true};
const t=Date.UTC(2026,11,2,7);
test("validate canonical airport IDs, flight numbers and weekdays",()=>{const r=validateSchedule({...raw,originAirportId:999});assert.equal(r.flightNumber,"1");assert.equal(r.originAirportId,1);assert.equal(r.destinationAirportId,2);assert.throws(()=>validateSchedule({...raw,destination:a}));assert.throws(()=>validateSchedule({...raw,days:[]}));assert.throws(()=>validateSchedule({...raw,departure:"24:00"}));assert.throws(()=>validateSchedule({...raw,modelIds:["fake"]}));assert.throws(()=>validateSchedule({...raw,destination:{...b,zone:null}}));});
test("duplicate active flight number on overlapping weekday rejected, inactive/disjoint accepted",()=>{assert.throws(()=>validateSchedules([raw,{...raw,id:2,days:[2]}]));assert.equal(validateSchedules([raw,{...raw,id:2,days:[1]}]).length,2);assert.equal(validateSchedules([raw,{...raw,id:2,enabled:false}]).length,2);});
test("distance and block estimate are plausible and missing fleet warns",()=>{const d=distanceNm(a,b);assert.ok(d>3400&&d<3600);const m=scheduleMetrics(validateSchedule(raw),[]);assert.ok(m.blockMinutes>420&&m.blockMinutes<550);assert.ok(m.warnings.some(w=>w.includes("No compatible")));assert.equal(scheduleMetrics(validateSchedule({...raw,blockMinutes:480})).blockMinutes,480);});
test("winter summer departure UTC and DST transition policies",()=>{assert.equal(localDepartureUtc(2026,12,2,"09:00","Europe/Berlin"),Date.UTC(2026,11,2,8));assert.equal(localDepartureUtc(2026,7,2,"09:00","Europe/Berlin"),Date.UTC(2026,6,2,7));assert.equal(localDepartureUtc(2026,3,29,"02:30","Europe/Berlin"),null);assert.equal(localDepartureUtc(2026,10,25,"02:30","Europe/Berlin"),Date.UTC(2026,9,25,0,30));});
test("weekly next occurrence and arrival use actual destination timezone",()=>{const r=validateSchedule({...raw,blockMinutes:480}),n=nextOccurrence(r,t);assert.equal(n.departure,Date.UTC(2026,11,2,8));assert.equal(n.arrival,Date.UTC(2026,11,2,16));assert.equal(n.dayOffset,0);assert.equal(nextOccurrence({...r,enabled:false},t),null);const night=nextOccurrence(validateSchedule({...raw,departure:"23:00",destination:{...b,zone:"Asia/Tokyo"},blockMinutes:600}),t);assert.equal(night.dayOffset,1);});
test("route edit, activation and deletion do not touch finance or fleet",()=>{const p={routes:[],balance:123,fleet:[],homebase:a};const n=saveSchedule(p,{route:{...raw,id:undefined}},3);assert.equal(n.routes[0].id,4);assert.equal(n.balance,123);const edited=saveSchedule(n,{route:{...n.routes[0],enabled:false}},4);assert.equal(edited.routes[0].enabled,false);assert.throws(()=>removeSchedule(edited,{id:4}));assert.equal(removeSchedule(edited,{id:4,confirmed:true}).routes.length,0);});
test("network deduplicates reverse directions and ignores inactive routes",()=>{const p={homebase:a,routes:[validateSchedule(raw),validateSchedule({...raw,id:2,flightNumber:"2",origin:b,destination:a}),validateSchedule({...raw,id:3,enabled:false,destination:{...b,id:3}})]};const n=activeNetwork(p);assert.equal(n.airports.length,2);assert.equal(n.pairs.length,1);assert.equal(n.pairs[0].weekly,6);assert.equal(networkGeoJSON(p).features.length,1);});
test("great circle lines split correctly at antimeridian",()=>{const s=routeSegments({lat:35,lng:170},{lat:40,lng:-170});assert.equal(s.length,2);for(const line of s)for(let i=1;i<line.length;i++)assert.ok(Math.abs(line[i][0]-line[i-1][0])<=180);assert.equal(s[0].at(-1)[0],180);assert.equal(s[1][0][0],-180);});
test("state migration and backup preserve schedule, cabin and finances",()=>{let s=createState(t);for(const x of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])s=transition(s,x,t);s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},t);s=transition(s,{type:"selectDraftHomebase",homebase:a},t);s=transition(s,{type:"foundAirline"},t);delete s.airlineProfile.routes;assert.equal(validateState(s).airlineProfile.routes.length,0);s=transition(s,{type:"purchaseAircraft",modelId:"a350-900",registration:"D-AIXA",liveryId:null},t);s=transition(s,{type:"saveSchedule",route:{...raw,id:undefined}},t);const r=readExport(makeExport(s,t),t,99);assert.equal(r.airlineProfile.routes.length,1);assert.equal(r.airlineProfile.fleet[0].cabin.economy.count,441);assert.equal(r.airlineProfile.balance,null);assert.equal(transition(r,{type:"newGame",confirmed:true},t).airlineProfile,null);});

test("hub rotation saves both legs atomically and rejects early return",()=>{
 const profile={operationsMode:"hub",homebase:a,routes:[],fleet:[],blockHistory:[],groundProfiles:[]};
 const out=validateSchedule({...raw,flightNumber:"100",modelIds:["a318-100"],blockMinutes:60,destination:{...b,zone:"Europe/Berlin"}});
 const back=continuationDraft(profile,out,"return",t);
 assert.equal(back.flightNumber,"101");assert.equal(back.departure,"11:00");
 assert.throws(()=>validateReturnTiming(profile,out,{...back,departure:"10:45"},t),/15 more min/);
 const n=saveSchedule(profile,{route:{...out,id:undefined},returnRoute:back},3,t);
 assert.equal(n.routes.length,2);assert.equal(n.routes[1].returnOfId,n.routes[0].id);
 assert.throws(()=>saveSchedule(profile,{route:{...out,id:undefined},returnRoute:{...back,departure:"10:45"}},3,t),/Insufficient turnaround/);
 assert.equal(profile.routes.length,0);
 assert.throws(()=>saveSchedule(n,{route:{...n.routes[1],departure:"10:45"}},4,t),/Insufficient turnaround/);
});

test("linked rotation edits atomically, earlier or later with planned turnaround",()=>{const p={operationsMode:"hub",homebase:a,routes:[],fleet:[],blockHistory:[],groundProfiles:[]},out=validateSchedule({...raw,flightNumber:"100",modelIds:["a318-100"],blockMinutes:60,destination:{...b,zone:"Europe/Berlin"}});const n=saveSchedule(p,{route:{...out,id:undefined},returnRoute:continuationDraft(p,out,"return",t)},3,t);const earlier={...n.routes[0],departure:"07:15",rotationTurnaroundMinutes:90};const back={...continuationDraft(n,earlier,"return",t),id:n.routes[1].id,flightNumber:"101",blockMinutes:65};const changed=saveSchedule(n,{route:earlier,returnRoute:back},4,t);assert.equal(changed.routes[0].departure,"07:15");assert.equal(changed.routes[1].departure,"09:45");assert.equal(changed.routes[1].id,n.routes[1].id);assert.equal(changed.routes[1].blockMinutes,65);assert.equal(n.routes[0].departure,"09:00");assert.throws(()=>saveSchedule(n,{route:earlier,returnRoute:{...back,departure:"09:30"}},4,t),/Insufficient turnaround/);assert.throws(()=>saveSchedule(n,{route:earlier,returnRoute:{...back,id:999}},4,t),/Linked return/);});

test("paired deletion retains atomic behavior",()=>{const p={operationsMode:"hub",homebase:a,routes:[],fleet:[],blockHistory:[],groundProfiles:[]},out=validateSchedule({...raw,flightNumber:"100",modelIds:["a318-100"],blockMinutes:60,destination:{...b,zone:"Europe/Berlin"}});const n=saveSchedule(p,{route:{...out,id:undefined},returnRoute:continuationDraft(p,out,"return",t)},3,t);assert.equal(removeSchedule(n,{id:n.routes[0].id,rotation:true,confirmed:true}).routes.length,0);assert.equal(n.routes.length,2);});

import {convertScheduleToUtc} from "../src/schedule.js";import {departuresBetween} from "../src/dispatcher.js";
test("UTC schedules use same UTC departure in winter and summer, legacy retains local time",()=>{const r=validateSchedule({...raw,days:[0,1,2,3,4,5,6],timeBasis:"utc",departure:"10:44",blockMinutes:60}),winter=Date.UTC(2026,11,4,10,40),summer=Date.UTC(2026,6,1,10,40);assert.equal(nextOccurrence(r,winter).departure,Date.UTC(2026,11,4,10,44));assert.equal(nextOccurrence(r,summer).departure,Date.UTC(2026,6,1,10,44));assert.equal(departuresBetween([r],winter,winter+10*60000)[0].scheduled,Date.UTC(2026,11,4,10,44));assert.equal(nextOccurrence({...r,timeBasis:undefined},Date.UTC(2026,11,4,9)).departure,Date.UTC(2026,11,4,9,44));assert.equal(validateSchedule(r).timeBasis,"utc");});
test("legacy UTC conversion preserves next departure and shifts weekday",()=>{const r=validateSchedule({...raw,days:[0],departure:"00:30",blockMinutes:60}),now=Date.UTC(2026,11,6,18),n=nextOccurrence(r,now),u=convertScheduleToUtc(r,now);assert.equal(u.departure,"23:30");assert.deepEqual(u.days,[6]);assert.equal(nextOccurrence(u,now).departure,n.departure);});
test("UTC return is calculated across midnight without airport offset",()=>{const out=validateSchedule({...raw,flightNumber:"100",days:[4],timeBasis:"utc",departure:"23:00",blockMinutes:60,modelIds:["a318-100"],rotationTurnaroundMinutes:90});const p={routes:[out],groundProfiles:[],blockHistory:[],operationsMode:"hub",homebase:a};const now=Date.UTC(2026,11,4,12),ret=validateSchedule({...continuationDraft(p,out,"return",now),id:2,blockMinutes:60});assert.equal(ret.timeBasis,"utc");assert.equal(ret.departure,"01:30");assert.deepEqual(ret.days,[5]);assert.equal(validateReturnTiming(p,out,ret,now).departure,Date.UTC(2026,11,5,1,30));});

test("flight gate profiles persist through schedule validation and edits",()=>{
 const route=validateSchedule({...raw,departureGateProfile:"Schengen",arrivalGateProfile:"International"});
 assert.equal(route.departureGateProfile,"Schengen");assert.equal(route.arrivalGateProfile,"International");
 assert.equal(validateSchedule({...route,arrivalGateProfile:""}).arrivalGateProfile,undefined);
 assert.throws(()=>validateSchedule({...route,arrivalGateProfile:42}));
});

test("direct flight stand selection validates identifiers and excludes named-group ambiguity",()=>{
 // Reuse a valid schedule from the fixture-independent homebase shape.
 const origin={id:101,ident:"AAAA",name:"Airport A",icao:"AAAA",iata:"",lat:48,lng:10,zone:"UTC"},destination={...origin,id:102,ident:"BBBB",icao:"BBBB",lng:12};
 const raw={id:123,origin,destination,flightNumber:"123",departure:"09:00",days:[1],modelIds:["a320-200"],enabled:true,departureStandIds:["way/1","node/2"],arrivalStandIds:["way/3"]};
 const saved=validateSchedule(raw);
 assert.deepEqual(saved.departureStandIds,raw.departureStandIds);assert.deepEqual(saved.arrivalStandIds,raw.arrivalStandIds);
 assert.deepEqual(validateSchedule(JSON.parse(JSON.stringify(saved))),saved);
 assert.throws(()=>validateSchedule({...raw,departureGateProfile:"Group"}));
 assert.throws(()=>validateSchedule({...raw,departureStandIds:["bad"]}));
 assert.throws(()=>validateSchedule({...raw,departureStandIds:["way/1","way/1"]}));
 assert.equal(validateSchedule({...raw,departureStandIds:[]}).departureStandIds,undefined);
});

test("mixed aircraft rotation keeps each turnaround independent and preserves settings on validation",()=>{
 const out=validateSchedule({...raw,modelIds:["a320neo","747-8"],blockMinutes:60,rotationTurnaroundMinutes:null});
 const p={groundProfiles:[],blockHistory:[],routes:[out]};
 assert.deepEqual(rotationTypeTimings(p,out).map(t=>[t.minimum,t.elapsed]),[[60,120],[135,195]]);
 assert.equal(routeTurnaroundMinutes(p,out,"a320neo"),60);
 assert.equal(routeTurnaroundMinutes(p,out,"747-8"),135);
 assert.deepEqual(validateSchedule(JSON.parse(JSON.stringify(out))),out);
 const ret=continuationDraft(p,out,"return",t);
 assert.equal(validateReturnTiming(p,out,ret,t).ready,nextOccurrence(out,t).departure+195*60000);
});

test("arrival gate restriction round trips and cannot be saved without a gate selection",()=>{
 const strict=validateSchedule({...raw,arrivalStandIds:["way/123"],arrivalGateRestricted:true});
 assert.equal(validateSchedule(JSON.parse(JSON.stringify(strict))).arrivalGateRestricted,true);
 assert.equal(validateSchedule({...raw,arrivalGateProfile:"Terminal 2",arrivalGateRestricted:true}).arrivalGateRestricted,true);
 assert.equal(validateSchedule({...raw,arrivalStandIds:["way/123"]}).arrivalGateRestricted,undefined);
 assert.throws(()=>validateSchedule({...raw,arrivalGateRestricted:true}),/Select at least one/);
 assert.throws(()=>validateSchedule({...raw,arrivalStandIds:["way/123"],arrivalGateRestricted:"true"}),/Invalid arrival gate restriction/);
});
