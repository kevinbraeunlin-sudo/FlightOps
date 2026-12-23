import test from "node:test";import assert from "node:assert/strict";
import {prepareProgressiveGround,finishProgressivePushback,groundPreviewPose,releaseAnchor,departureRunwayScore,departureQueuePenalty} from "../src/progressiveGround.js";
import {bearing,offset,distance} from "../src/runwayPlanning.js";
const j={lat:48.001,lng:10},park=offset(j,0,.04),left=offset(j,270,.06),right=offset(j,90,.16),entry=offset(right,180,.06),opposite=offset(entry,90,1.6),coord=p=>({lat:p.lat,lon:p.lng});
const stand={id:"way/10",label:"G1",parkingVersion:2,requiresPushback:true,position:park,heading:bearing(park,j)+180,nodeId:1,accessPath:[park,j],maxWingspanM:40};
const nodes={1:coord(j),2:coord(left),3:coord(right),4:coord(entry),5:coord(opposite)};
const edges=[[1,2],[1,3],[3,4]].map(([from,to])=>({from,to,kind:"taxiway",wayId:"way/20",lengthM:distance({lat:nodes[from].lat,lng:nodes[from].lon},{lat:nodes[to].lat,lng:nodes[to].lon})*1852}));
const data={features:[{id:stand.id,kind:"parking_position"},{id:"way/20",kind:"taxiway",nodeIds:[2,1,3,4]},{id:"way/30",kind:"runway",ref:"09/27",nodeIds:[4,5]}],graph:{nodes,edges:[...edges,{from:4,to:5,kind:"runway",wayId:"way/30",lengthM:2963}],positions:[{featureId:stand.id,connectedNodeIds:[1]}]}};
const origin={id:1,lat:j.lat,lng:j.lng},destination={id:2,lat:48,lng:12},route={id:1,origin,destination},at=Date.UTC(2026,11,7);
const ctx={data,profile:{},environmentAt:t=>({wall:t,winds:{},runways:{1:[{le:"09",he:"27",lePoint:entry,hePoint:opposite,lengthFt:9700,surface:"ASP"}]}})};
test("mapped pushback runs from stand to actual stopped pose, then re-routes without a second pushback",()=>{const g=prepareProgressiveGround(ctx,route,"a320neo",stand,at);assert.equal(g.stage,"Pushback");assert.equal(g.taxi,undefined);assert.ok(distance(groundPreviewPose(g,at),park)<1e-6);assert.throws(()=>finishProgressivePushback(ctx,route,"a320neo",g,g.endsAt-1));const done=finishProgressivePushback(ctx,route,"a320neo",g,g.endsAt);assert.equal(done.stage,"Taxi route ready");assert.equal(done.routeComputedAt,g.endsAt);assert.ok(distance(done.pose,done.taxi.points[0])*1852<.1);assert.ok(done.pose.groundSpeedKt<.02);assert.ok(distance(done.taxi.points[0],park)*1852>20);assert.equal(done.release.nodeId,1);assert.deepEqual(finishProgressivePushback(ctx,route,"a320neo",JSON.parse(JSON.stringify(g)),g.endsAt),done);});
test("no route at release leaves stopped pose, not old taxi route or runway clearance",()=>{const g=prepareProgressiveGround(ctx,route,"a320neo",stand,at);const result=finishProgressivePushback({...ctx,environmentAt:t=>({wall:t,runways:{1:[]},winds:{}})},route,"a320neo",g,g.endsAt);assert.equal(result.stage,"Blocked");assert.equal(result.taxi,undefined);assert.ok(result.pose.groundSpeedKt<.02);assert.equal(releaseAnchor(data,g.reverse,{...result.pose,groundSpeedKt:5}),null);});

test("parallel Munich departure ends use taxi distance rather than runway identifier or minor bearing differences",()=>{
 const north={ident:"08L",heading:79.95},south={ident:"08R",heading:80.1};
 assert.ok(departureRunwayScore(south,245,1400)<departureRunwayScore(north,245,3500));
 assert.ok(departureRunwayScore(north,245,1400)<departureRunwayScore(south,245,3500));
 assert.equal(departureRunwayScore(north,245,1400),departureRunwayScore(south,245,1400));
});
test("a suitable more direct Frankfurt departure can justify a longer taxi route",()=>{
 const west={ident:"25C",heading:250},south={ident:"18",heading:180};
 assert.ok(departureRunwayScore(south,165,2400)<departureRunwayScore(west,165,1200));
 assert.ok(departureRunwayScore(west,260,1200)<departureRunwayScore(south,260,2400));
});

test("busy departure runway and individual entry incur independent queue costs",()=>{
 const load={runways:{"08L":5,"08R":0},entries:{"08L:101":3,"08L:102":0}};
 assert.ok(departureQueuePenalty(load,"08L",101)>departureQueuePenalty(load,"08L",102));
 assert.ok(departureQueuePenalty(load,"08L",102)>departureQueuePenalty(load,"08R",201));
 assert.equal(departureQueuePenalty(null,"08R",201),0);
});

import {refreshParkedDepartureStand} from "../src/progressiveGround.js";
import {departurePlanRetryEligible,departurePlanWakeAt,DEPARTURE_PLAN_RETRY_MS} from "../src/departurePlanRetry.js";
test("saved blocked preflight retries only before OUT and at identical stopped stand",()=>{const t={phase:"Ready for departure"},g={stage:"Blocked",stand,reason:"No valid mapped pushback or forward exit"},r={scheduled:at,actual:{},groundPreview:g};assert.ok(departurePlanRetryEligible(t,r,stand));assert.equal(departurePlanWakeAt(t,r,stand,at,1000),at+1000);assert.equal(departurePlanWakeAt(t,{...r,groundPreview:{...g,departureRetryAt:at+DEPARTURE_PLAN_RETRY_MS}},stand,at,1000),at+DEPARTURE_PLAN_RETRY_MS);assert.ok(!departurePlanRetryEligible(t,{...r,actual:{OUT:at}},stand));assert.ok(!departurePlanRetryEligible(t,{...r,groundPreview:{...g,reverse:[park,j]}},stand));assert.ok(!departurePlanRetryEligible(t,{...r,groundPreview:{...g,pose:{...park,heading:stand.heading,groundSpeedKt:3}}},stand));assert.ok(!departurePlanRetryEligible(t,r,{...stand,position:right}));assert.ok(!departurePlanRetryEligible({...t,phase:"Taxi-out"},r,stand));});
test("stale parked access can refresh only from exact current mapped stop and heading",()=>{const stale={...stand,nodeId:99,accessPath:[park,left]};assert.deepEqual(refreshParkedDepartureStand(stale,stand,data),stand);assert.equal(refreshParkedDepartureStand(stale,{...stand,heading:stand.heading+180},data),null);assert.equal(refreshParkedDepartureStand(stale,{...stand,id:"way/999"},data),null);assert.equal(refreshParkedDepartureStand(stale,{...stand,nodeId:2},data),null);});

import {legacyGate67RecoveryEligible,verifiedDepartureHandoff} from "../src/progressiveGround.js";
import {planGroundDepartureVerified} from "../src/groundMovement.js";
import {liveGroundPath,livePose,liveShape} from "../src/liveAircraftGround.js";
import {blockedDepartureReport} from "../src/blockedDepartureReport.js";
test("legacy Gate67 recovery is exact-source scoped, never a native admission or a different stand",()=>{
 const d={source:"OSM",features:[{id:"way/514065005",kind:"parking_position",ref:"67"}]},r={origin:{icao:"MMMX"}},s={id:"way/514065005",label:"67",position:park};
 assert.equal(legacyGate67RecoveryEligible(d,r,"787-9",s),true);
 assert.equal(legacyGate67RecoveryEligible({...d,source:"x-plane-apt.dat"},r,"787-9",s),false);
 assert.equal(legacyGate67RecoveryEligible(d,r,"777-300er",s),false);
 assert.equal(legacyGate67RecoveryEligible(d,r,"787-9",{...s,id:"xp-stand/57"}),false);
 assert.equal(legacyGate67RecoveryEligible(d,{origin:{icao:"MMMY"}},"787-9",s),false);
});
test("verified departure search rejects candidates before selection without inventing a route",()=>{
 const runway={ident:"09",threshold:entry,opposite,lengthFt:9700,heading:bearing(entry,opposite),wind:null};
 const base=planGroundDepartureVerified(data,ctx.profile,1,"a320neo",stand,runway,1,()=>true);
 assert.ok(base);
 let examined=0;
 const rejected=planGroundDepartureVerified(data,ctx.profile,1,"a320neo",stand,runway,1,()=>{examined++;return false;});
 assert.ok(examined>0);assert.equal(rejected,null);
 const barriers=[{key:"09/27",shape:liveShape({...entry,heading:90},"a380-800",origin)}];
 assert.equal(verifiedDepartureHandoff(data,origin,"a320neo",stand,runway,base,[]),false);
 assert.equal(verifiedDepartureHandoff(data,origin,"a320neo",{...stand,position:right},runway,base,barriers),false);
});
test("blocked departure diagnostic retains exact stand and pack, excludes moved tails, no mutation",()=>{
 const g={stage:"Blocked",stand,reason:"No valid mapped pushback or forward exit",departureRetryAt:at+900000};
 const record={routeId:1,originId:1,scheduled:at,actual:{},groundPreview:g};
 const p={fleet:[{id:1,registration:"XA-MAC"},{id:2,registration:"XA-OTHER"}],routes:[route],airportPreferences:[{airportId:1}]};
 const state={revision:3,poeOperations:{scenario:{profile:p},lifecycle:{cursor:at,tails:[{id:1,modelId:"787-9",phase:"Ready for departure",flightKey:"one"},{id:2,phase:"Ready for departure",flightKey:"two"}],records:{one:record,two:{...record,actual:{OUT:at}}},parkedStands:{1:stand}},environmentSignature:[[1,123,456]],weather:{winds:{}}}};
 const before=JSON.stringify(state),report=blockedDepartureReport(state,{ground:{1:data},runways:{1:[]},stands:{1:[stand]}},at);
 assert.equal(report.blocked.length,1);assert.equal(report.blocked[0].tail.registration,"XA-MAC");assert.equal(report.blocked[0].parkedStand,stand);assert.equal(report.airports[0].ground,data);assert.equal(JSON.stringify(state),before);
});
