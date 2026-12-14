import test from "node:test";
import assert from "node:assert/strict";
import {queueGhostWave,retireGhostDepartures,processGhostQueue,ghostGroundProtection} from "../src/poeGhostTraffic.js";
import {offset} from "../src/runwayPlanning.js";
const at=Date.UTC(2026,11,7),state={cursor:at,tails:[],records:{},initialStands:{},queue:[]};
test("wave schedules deterministic live injections with explicit bounds",()=>{
 const command={direction:"arrival",carrier:"DLH",modelId:"a320neo",count:3,intervalSeconds:120};
 const next=queueGhostWave(state,command);assert.deepEqual(next.ghostQueue.map(q=>q.at),[at,at+120000,at+240000]);assert.equal(state.ghostQueue,undefined);
 assert.throws(()=>queueGhostWave(state,{...command,count:21}));assert.throws(()=>queueGhostWave(state,{...command,modelId:"no"}));
 assert.deepEqual(queueGhostWave(state,command),next);
});
test("ghost departure despawn only after actual airborne 10 NM boundary, no fake arrival",()=>{
 const o={lat:48.69,lng:9.22},r={ghost:{direction:"departure"},actual:{OUT:at-2000,OFF:at-1000},groundPreview:{pose:{...offset(o,90,9),airborne:true},tower:{stage:"Handoff",plan:{runwayEndPoint:o}}}};
 const s={...state,tails:[{id:1,phase:"Airborne",flightKey:"a"}],records:{a:r}};
 retireGhostDepartures(s);assert.equal(s.tails.length,1);
 r.groundPreview.pose={...offset(o,90,10.01),airborne:true};retireGhostDepartures(s);
 assert.equal(s.tails.length,0);assert.equal(s.ghostArchive.length,1);assert.equal(s.ghostArchive[0].actual.IN,undefined);assert.equal(s.ghostArchive[0].actual.ON,undefined);
});

import {restoreLifecycle} from "../src/progressiveLifecycle.js";
import {advanceLiveProgressiveDay,liveLabMarkers} from "../src/progressiveLiveLab.js";
import {distance} from "../src/runwayPlanning.js";
test("12 NM arrival injection enters real Approach and Tower, never fabricates OUT or OFF",()=>{
 const home={id:1,icao:"TEST",lat:48.69,lng:9.22,elevationFt:1000},end=offset(home,90,3300/1852),remote={id:2,lat:48,lng:8,icao:"REMO",elevationFt:500};
 const data={features:[{id:1,kind:"runway",ref:"09/27",nodeIds:[1,2],geometry:[{lat:home.lat,lon:home.lng},{lat:end.lat,lon:end.lng}]}],graph:{nodes:{1:{lat:home.lat,lon:home.lng},2:{lat:end.lat,lon:end.lng}},edges:[],positions:[]}};
 const scenario={profile:{homebase:home,fleet:[],routes:[{id:1,origin:remote,destination:home}],airportPreferences:[],groundProfiles:[],blockHistory:[],unlimitedTestFunds:true},carriers:{},assignments:{}};
 const env={wall:at,ground:{1:data},stands:{1:[]},runways:{1:[{le:"09",he:"27",lePoint:home,hePoint:end,lengthFt:3300/.3048,surface:"ASP"}]},winds:{1:{direction:90,speedKt:10,observedAt:at}}};
 const s=queueGhostWave({...state,version:1,groundMode:"live-outbound"},{direction:"arrival",carrier:"DLH",modelId:"a320neo",count:1,intervalSeconds:120});
 processGhostQueue(s,scenario,env);assert.equal(s.tails.length,1,JSON.stringify(s.ghostQueue));
 const key=s.tails[0].flightKey,r=s.records[key],g=r.groundPreview;assert.equal(g.approach.stage,"Final");assert.ok(Math.abs(distance(g.pose,g.approach.runway.threshold)-12)<1e-6);assert.deepEqual(r.actual,{});assert.equal(liveLabMarkers(s,scenario)[0].parked,false);assert.ok(liveLabMarkers(s,scenario)[0].ghost);assert.deepEqual(restoreLifecycle(s),s);
 const c={profile:scenario.profile,data,environmentAt:time=>({...env,wall:time})},done=advanceLiveProgressiveDay(s,at+800000,c),rr=done.records[key];assert.ok(rr.actual.ON>at);assert.equal(rr.actual.OUT,undefined);assert.equal(rr.actual.OFF,undefined);assert.equal(rr.actual.IN,undefined);assert.deepEqual(restoreLifecycle(done),done);
});

import {liveGroundPath,livePose,liveStoppingShapes} from "../src/liveAircraftGround.js";
test("ghost stand admission protects committed moving stopping envelope",()=>{
 const home={id:1,lat:48.69,lng:9.22},points=[home,offset(home,90,500/1852)],modelId="a320neo";
 const path=liveGroundPath(points,modelId,25),s=100,v=6,pose=livePose(path,s,v);
 const g={stage:"Taxi-out",taxi:{points,speedKt:25},motion:{s,v,end:path.length,complete:false},pose};
 const state={tails:[{id:1,modelId,airportId:1,flightKey:"a"}],records:{a:{groundPreview:g}}};
 assert.deepEqual(ghostGroundProtection(state,home),liveStoppingShapes({id:1,modelId,path,s,v,end:path.length,pose},home));
});
