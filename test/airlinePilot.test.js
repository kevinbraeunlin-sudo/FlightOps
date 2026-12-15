import test from "node:test";
import assert from "node:assert/strict";
import {airlinePilotScenario,initAirlinePilot} from "../src/airlinePilot.js";
import {planProgressiveRotations} from "../src/progressiveRotation.js";
const from=Date.UTC(2026,11,14,6),to=from+6*3600000;
const a={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,elevationFt:1487,zone:"UTC"};
const b={id:2,ident:"EDDS",icao:"EDDS",iata:"STR",name:"Stuttgart",lat:48.69,lng:9.22,elevationFt:1276,zone:"UTC"};
const fleet=[{id:91,modelId:"a320neo",registration:"D-TEST",location:a,acquiredAt:from-86400000}];
const leg=(id,origin,destination,departure,extra={})=>({id,origin,destination,departure,flightNumber:String(id),days:[0],timeBasis:"utc",enabled:true,modelIds:["a320neo"],blockMinutes:60,...extra});
const profile={airlineIcao:"DLH",homebase:a,fleet,routes:[leg(112,a,b,"07:30"),leg(113,b,a,"10:00",{returnOfId:112})],groundProfiles:[],blockHistory:[]};
test("airline pilot keeps real profile IDs, date and route times without fictional assignments or save changes",()=>{
 const before=JSON.stringify(profile),s=airlinePilotScenario(profile,from,to);
 assert.equal(JSON.stringify(profile),before);assert.notEqual(s.profile,profile);
 assert.equal(s.from,from);assert.equal(s.to,to);assert.deepEqual(s.mappedAirports.map(a=>a.id),[1,2]);assert.equal(s.carriers[91],"DLH");assert.equal(s.assignments,undefined);
 const plan=planProgressiveRotations(s.profile,null,from,to);
 assert.deepEqual(plan.rows.map(r=>[r.routeId,r.aircraftId,r.scheduled]),[[112,91,from+90*60000],[113,91,from+240*60000]]);
 s.profile.routes[0].departure="08:00";assert.equal(profile.routes[0].departure,"07:30");
});
test("pilot rejects existing operations, future deliveries, missing infrastructure and invalid time horizon",()=>{
 assert.throws(()=>airlinePilotScenario({...profile,dispatch:{flights:[{}]}},from,to),/verified migration/);
 assert.throws(()=>airlinePilotScenario({...profile,dispatch:{tails:[{last:{}}]}},from,to),/verified migration/);
 assert.throws(()=>airlinePilotScenario({...profile,dispatch:{gateState:{occupied:[{}]}}},from,to),/verified migration/);
 assert.throws(()=>airlinePilotScenario({...profile,fleet:[{...fleet[0],acquiredAt:from+60000}]},from,to),/delivered/);
 assert.throws(()=>airlinePilotScenario(profile,from,to+86400000),/horizon/);
 assert.throws(()=>airlinePilotScenario({...profile,routes:[]},from,to),/No active flight/);
 assert.throws(()=>initAirlinePilot(profile,{ground:{},runways:{}},from,to),/verified airport/);
});

import {transition,createState} from "../src/clockCore.js";
import {makeExport,readExport,validateState,preparedSaveRecord} from "../src/storage.js";
import {initLiveProgressiveDayFromOccupancy} from "../src/progressiveLiveLab.js";
import {airlinePilotScenario as scenarioFor} from "../src/airlinePilot.js";
test("normal airline save and backup preserve an isolated trial without changing the production profile",()=>{
 let s=createState(from);
 for(const action of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])s=transition(s,action,from);
 s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},from);
 s=transition(s,{type:"selectDraftHomebase",homebase:a},from);
 s=transition(s,{type:"foundAirline"},from);
 s=transition(s,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-TEST",liveryId:null},from);
 s=transition(s,{type:"saveSchedule",route:{...leg(112,a,b,"07:30"),id:undefined}},from);
 const prior=JSON.stringify(s.airlineProfile),scenario=scenarioFor(s.airlineProfile,from,from+86400000);
 const lifecycle=initLiveProgressiveDayFromOccupancy(scenario,[],from,from+86400000);
 s.poeTrial={version:1,trial:true,scenario,lifecycle,environmentSignature:scenario.mappedAirports.map(a=>[a.id,1,1]),weather:{winds:{},runwayConditions:{}}};
 const saved=validateState(s);
 assert.deepEqual(saved.poeTrial.lifecycle,lifecycle);
 assert.equal(JSON.stringify(saved.airlineProfile),prior);
 const restored=readExport(JSON.parse(JSON.stringify(makeExport(saved,from))),from,99);
 assert.deepEqual(restored.poeTrial,saved.poeTrial);
 assert.equal(JSON.stringify(restored.airlineProfile),prior);
 const next=transition(restored,{type:"discardAirlineTrial",confirmed:true},from);
 assert.equal(next.poeTrial,undefined);assert.equal(JSON.stringify(next.airlineProfile),prior);
 const bad=JSON.parse(JSON.stringify(saved));bad.poeTrial.lifecycle.records[Object.keys(bad.poeTrial.lifecycle.records)[0]].actual.IN=from;
 assert.throws(()=>validateState(bad),/Invalid milestone history/);
 assert.equal(transition(saved,{type:"newGame",confirmed:true},from).poeTrial,undefined);
 const committed=preparedSaveRecord({schema:1,state:restored,history:[]},{...restored,revision:restored.revision+1},restored.revision,"syncAirlineTrial");
 assert.equal(committed.history.length,0);assert.deepEqual(committed.state.poeTrial,restored.poeTrial);
});

import {extendTrialHorizon} from "../src/rollingAirlineTrial.js";
import {advanceLifecycle,applyLifecycleEvent,restoreLifecycle} from "../src/progressiveLifecycle.js";
import {restoreSavedAirlineTrial} from "../src/savedAirlineTrial.js";
const DAY=86400000,M=60000;
function rollingFixture(p,at){
 const scenario=scenarioFor(p,at,at+DAY,{rolling:true});
 return {version:1,trial:true,scenario,lifecycle:initLiveProgressiveDayFromOccupancy(scenario,[],at,at+DAY),environmentSignature:scenario.mappedAirports.map(a=>[a.id,1,1]),weather:{winds:{},runwayConditions:{}}};
}
test("rolling horizon adds dated duties without resetting airborne state or reusing flight keys",()=>{
 const at=Date.UTC(2026,11,14,12),p={...profile,routes:[leg(112,a,b,"23:30",{days:[0,1]}),leg(113,b,a,"02:30",{days:[1,2],returnOfId:112})]};
 let trial=rollingFixture(p,at);
 let l=trial.lifecycle,t=l.tails[0],key=t.flightKey;
 const dep=Date.UTC(2026,11,14,23,30);
 for(const [kind,offset,extra] of [["OUT",0,{mode:"rollout"}],["HOLDING_POINT",1,{}],["LINE_UP",2,{}],["OFF",3,{}]])l=applyLifecycleEvent(l,{kind,at:dep+offset*M,tailId:t.id,flightKey:key,...extra});
 l=advanceLifecycle(l,at+12*60*M);
 trial={...trial,lifecycle:l};
 const expanded=extendTrialHorizon(trial);
 assert.equal(expanded.scenario.to,at+2*DAY);
 assert.deepEqual(expanded.lifecycle.records[key],l.records[key]);
 assert.equal(expanded.lifecycle.tails[0].phase,"Airborne");
 assert.equal(expanded.lifecycle.tails[0].airportId,null);
 assert.equal(Object.keys(expanded.lifecycle.records).length,4);
 assert.equal(new Set(expanded.lifecycle.tails[0].duties.map(d=>d.routeId+":"+d.scheduled)).size,4);
 assert.deepEqual(restoreSavedAirlineTrial(JSON.parse(JSON.stringify(expanded)),p=>p),expanded);
});
test("no-service days retain future airport scope and can plan later service without fictional flights",()=>{
 const at=Date.UTC(2026,11,14),p={...profile,routes:[leg(112,a,b,"07:30",{days:[1]})]};
 let trial=rollingFixture(p,at);
 assert.equal(Object.keys(trial.lifecycle.records).length,0);
 assert.deepEqual(trial.scenario.mappedAirports.map(a=>a.id),[1,2]);
 trial.lifecycle=advanceLifecycle(trial.lifecycle,at+12*60*M);
 const next=extendTrialHorizon(trial);
 assert.equal(Object.keys(next.lifecycle.records).length,1);
 assert.equal(next.lifecycle.tails[0].airportId,a.id);
 assert.equal(next.lifecycle.records[next.lifecycle.tails[0].flightKey].actual.OUT,undefined);
 assert.ok(next.lifecycle.queue.every(e=>e.at>next.lifecycle.cursor));
 assert.deepEqual(restoreLifecycle(next.lifecycle),next.lifecycle);
});
test("terminal cleanup is not repeated when a previously idle tail receives next-day work",()=>{
 const at=Date.UTC(2026,11,14),p={...profile,routes:[leg(112,a,b,"07:30"),leg(113,b,a,"02:30",{days:[1]})]};
 let trial=rollingFixture(p,at),l=trial.lifecycle,key=l.tails[0].flightKey;
 const dep=at+450*M;
 for(const [kind,offset,extra] of [["OUT",0,{mode:"rollout"}],["HOLDING_POINT",1,{}],["LINE_UP",2,{}],["OFF",3,{}],["ON",60,{airportId:b.id}],["RUNWAY_VACATED",61,{}],["IN",62,{airportId:b.id}]])l=applyLifecycleEvent(l,{kind,at:dep+offset*M,tailId:91,flightKey:key,...extra});
 l=advanceLifecycle(l,at+12*60*M);
 assert.equal(l.records[key].arrivalService.status,"complete");
 const oldService=JSON.parse(JSON.stringify(l.records[key].arrivalService));
 const expanded=extendTrialHorizon({...trial,lifecycle:l}),t=expanded.lifecycle.tails[0],r=expanded.lifecycle.records[t.flightKey];
 assert.equal(r.turnaround.previousFlightKey,key);
 assert.equal(r.turnaround.onBlockAt,l.records[key].actual.IN);
 assert.deepEqual(expanded.lifecycle.records[key].arrivalService,oldService);
 assert.ok(t.tasks.every(x=>!["deboard","unload","clean"].includes(x.id)));
 assert.ok(expanded.lifecycle.queue.every(e=>e.at>expanded.lifecycle.cursor));
});

test("rolling extension during terminal cleanup attaches next duty only after existing service finishes",()=>{
 const at=Date.UTC(2026,11,14),p={...profile,routes:[leg(112,a,b,"10:50"),leg(113,b,a,"02:30",{days:[1]})]};
 let trial=rollingFixture(p,at),l=trial.lifecycle,key=l.tails[0].flightKey;
 const dep=at+650*M;
 for(const [kind,offset,extra] of [["OUT",0,{mode:"rollout"}],["HOLDING_POINT",1,{}],["LINE_UP",2,{}],["OFF",3,{}],["ON",60,{airportId:b.id}],["RUNWAY_VACATED",61,{}],["IN",62,{airportId:b.id}]])l=applyLifecycleEvent(l,{kind,at:dep+offset*M,tailId:91,flightKey:key,...extra});
 l=advanceLifecycle(l,at+12*60*M);
 assert.equal(l.tails[0].arrivalServiceKey,key);
 const expanded=extendTrialHorizon({...trial,lifecycle:l});
 assert.equal(expanded.lifecycle.tails[0].flightKey,null);
 assert.equal(expanded.lifecycle.tails[0].arrivalServiceKey,key);
 const done=advanceLifecycle(expanded.lifecycle,at+13*60*M);
 const t=done.tails[0],r=done.records[t.flightKey];
 assert.equal(t.arrivalServiceKey,undefined);
 assert.equal(done.records[key].arrivalService.status,"complete");
 assert.equal(r.turnaround.previousFlightKey,key);
 assert.ok(t.tasks.every(x=>!["deboard","unload","clean"].includes(x.id)));
 assert.ok(done.queue.every(e=>e.at>done.cursor));
});

import {canSelectPoe,poeOperationsView} from "../src/poeOperations.js";
function freshPoeState(){
 let s=createState(from);
 for(const action of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])s=transition(s,action,from);
 s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},from);
 s=transition(s,{type:"selectDraftHomebase",homebase:a},from);
 s=transition(s,{type:"foundAirline"},from);
 s=transition(s,{type:"selectPoeEngine",enabled:true,confirmed:true},from);
 s=transition(s,{type:"purchaseAircraft",modelId:"a320neo",registration:"D-TEST",liveryId:null},from);
 s=transition(s,{type:"saveSchedule",route:{...leg(112,a,b,"07:30"),id:undefined}},from);
 return s;
}
test("POE selection prevents any legacy dispatch while the player prepares a fresh airline",()=>{
 const s=freshPoeState();
 assert.equal(s.poeMode,true);assert.equal(s.airlineProfile.dispatch,undefined);
 assert.throws(()=>transition(s,{type:"startDispatcher"},from),/Start POE/);
 assert.throws(()=>transition(s,{type:"syncDispatcher"},from),/Start POE/);
 assert.throws(()=>transition(s,{type:"startAirlineTrial",confirmed:true},from),/legacy setup/);
 assert.throws(()=>transition(s,{type:"startPoeOperations",confirmed:true},from,{ground:{},runways:{}}),/verified airport/);
 assert.equal(validateState(s).poeMode,true);
 assert.equal(transition(s,{type:"selectPoeEngine",enabled:false,confirmed:true},from).poeMode,undefined);
 assert.equal(canSelectPoe({...s.airlineProfile,dispatch:{flights:[{}]}}),false);
});
test("authoritative POE save restores without legacy dispatcher and protects active ground configuration",()=>{
 let s=freshPoeState();
 const runtime=rollingFixture(s.airlineProfile,from);
 s={...s,poeOperations:runtime};
 const saved=validateState(s);
 const restored=readExport(JSON.parse(JSON.stringify(makeExport(saved,from))),from,99);
 assert.deepEqual(restored.poeOperations,saved.poeOperations);
 assert.equal(restored.airlineProfile.dispatch,undefined);
 const view=poeOperationsView(restored.poeOperations,from);
 assert.equal(view.active,true);assert.equal(view.tails[0].aircraft.registration,"D-TEST");
 assert.equal(view.flights[0].actual.OUT,undefined);assert.equal(view.flights[0].departure,null);
 assert.throws(()=>transition(restored,{type:"resetDispatcher",confirmed:true},from),/locked/);
 assert.throws(()=>transition(restored,{type:"saveGroundProfile",profile:{}},from),/locked/);
 assert.throws(()=>validateState({...restored,poeMode:undefined}),/Conflicting operations engines/);
 const n=transition(restored,{type:"newGame",confirmed:true},from);
 assert.equal(n.poeOperations,undefined);assert.equal(n.poeMode,undefined);
});

import {updatePoeNetwork} from "../src/poeNetworkEdits.js";
import {trialEnvironmentSignature} from "../src/savedAirlineTrial.js";
test("live timetable edit preserves attached flight, replans later duties and rejects incompatible committed changes",()=>{
 const state=freshPoeState(),p=state.airlineProfile,first=p.routes[0],rt=rollingFixture(p,from);
 const env={ground:Object.fromEntries(rt.scenario.mappedAirports.map(a=>[a.id,{graph:{nodes:{},edges:[]}}])),runways:Object.fromEntries(rt.scenario.mappedAirports.map(a=>[a.id,[{}]]))};
 rt.environmentSignature=trialEnvironmentSignature(rt.scenario,env);
 const before=JSON.stringify(rt),key=rt.lifecycle.tails[0].flightKey;
 const nextRoute={...first,id:first.id+100,flightNumber:"222",origin:first.destination,destination:first.origin,departure:"10:30"};
 const next=updatePoeNetwork(rt,{...p,routes:[first,nextRoute]},env,{type:"saveSchedule"});
 assert.equal(JSON.stringify(rt),before);
 assert.deepEqual(next.lifecycle.records[key],rt.lifecycle.records[key]);
 assert.deepEqual(next.lifecycle.queue,rt.lifecycle.queue);
 assert.equal(Object.values(next.lifecycle.records).find(r=>r.routeId===nextRoute.id).aircraftId,p.fleet[0].id);
 assert.equal(next.lifecycle.tails[0].duties.length,2);
 assert.throws(()=>updatePoeNetwork(rt,{...p,routes:[{...first,flightNumber:"999"}]},env,{type:"saveSchedule"}),/assigned duty/);
 const removed=updatePoeNetwork(next,p,env,{type:"removeSchedule"});
 assert.equal(removed.lifecycle.tails[0].duties.length,1);
 assert.deepEqual(removed.lifecycle.records[key],rt.lifecycle.records[key]);
});

import {ensureTrialPlanningLead,advanceSavedAirlineTrial} from "../src/savedAirlineTrial.js";
test("old 24-hour saved horizon expands to a strictly future 48-hour planning boundary without rewinding",()=>{
 const at=Date.UTC(2026,11,14,12),p={...profile,routes:[leg(112,a,b,"23:30",{days:[0,1]}),leg(113,b,a,"02:30",{days:[1,2],returnOfId:112})]};
 let trial=rollingFixture(p,at);trial={...trial,lifecycle:advanceLifecycle(trial.lifecycle,at+60*M)};
 const cursor=trial.lifecycle.cursor,before=JSON.stringify(trial);
 const next=ensureTrialPlanningLead(trial,2*DAY);
 assert.equal(next.scenario.to,at+3*DAY);assert.ok(next.scenario.to-2*DAY>cursor);
 assert.equal(next.lifecycle.cursor,cursor);assert.equal(JSON.stringify(trial),before);
 for(const [key,r] of Object.entries(trial.lifecycle.records))assert.deepEqual(next.lifecycle.records[key],r);
 assert.equal(ensureTrialPlanningLead(next,2*DAY),next);
 const env={ground:Object.fromEntries(trial.scenario.mappedAirports.map(a=>[a.id,{features:[],nodes:[],edges:[],graph:{nodes:{},edges:[]}}])),runways:Object.fromEntries(trial.scenario.mappedAirports.map(a=>[a.id,[{}]]))};
 trial={...trial,environmentSignature:trialEnvironmentSignature(trial.scenario,env)};
 const restored=advanceSavedAirlineTrial(trial,env,cursor,{planningLeadMs:2*DAY});
 assert.equal(restored.lifecycle.cursor,cursor);assert.equal(restored.scenario.to,at+3*DAY);
});
