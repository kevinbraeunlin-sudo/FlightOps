import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance,bearing} from "../src/runwayPlanning.js";
import {runwayBarriers,liveRunwayIntrusion} from "../src/liveAircraftGround.js";
import {prepareProgressiveTaxiIn} from "../src/progressiveTaxiIn.js";
import {advanceLiveProgressiveDay,liveLabMarkers} from "../src/progressiveLiveLab.js";
const o={id:1,icao:"TEST",lat:48.69,lng:9.22,elevationFt:1000},p=(h,m,from=o)=>offset(from,h,m/1852);
const runwayNode=p(90,2200),release=p(180,120,runwayNode),junction=p(180,220,release),park=p(180,100,junction);
const coord=q=>({lat:q.lat,lon:q.lng}),edge=(a,b,m)=>({from:a,to:b,kind:"taxiway",lengthM:m,oneway:"yes",wayId:"way/7"});
const stand={id:"way/9",label:"G1",remote:false,maxWingspanM:36,parkingVersion:2,terminalNear:true,nodeId:4,position:park,heading:bearing(junction,park),accessPath:[park,junction]};
const data={features:[{id:"way/1",kind:"runway",ref:"09/27",nodeIds:[1,2],geometry:[coord(o),coord(p(90,3300))]},{id:"way/7",kind:"taxiway",nodeIds:[2,3,4],geometry:[coord(runwayNode),coord(release),coord(junction)]},{id:"way/9",kind:"parking_position",nodeIds:[4,5],geometry:[coord(junction),coord(park)]}],graph:{nodes:{1:coord(o),2:coord(runwayNode),3:coord(release),4:coord(junction),5:coord(park)},edges:[edge(2,3,120),edge(3,4,220)],positions:[{featureId:stand.id,connectedNodeIds:[4]}]}};
const key="1:0",pose={...release,heading:bearing(runwayNode,release),groundSpeedKt:0,altitudeFt:1000,aglFt:0,airborne:false};
const route={id:1,origin:{id:2,lat:48,lng:8},destination:o};
const profile={homebase:o,fleet:[{id:1,modelId:"a320neo",location:o,acquiredAt:0}],routes:[route],airportPreferences:[]};
const ctx={profile,data,environmentAt:at=>({wall:at,stands:{1:[stand]},runways:{},winds:{}})};
function state(){return {version:1,cursor:0,groundMode:"live-outbound",initialStands:{},queue:[],tails:[{id:1,modelId:"a320neo",airportId:1,phase:"Taxi-in",phaseAt:0,flightKey:key,nextIndex:0,duties:[],tasks:[]}],records:{[key]:{aircraftId:1,routeId:1,scheduled:-5000,originId:2,destinationId:1,actual:{OUT:-5000,OFF:-4000,ON:-1000},groundPreview:{live:true,stage:"Awaiting taxi-in",pose,landing:{stage:"Vacated",modelId:"a320neo",routeId:1,vacatedAt:0,plan:{airportId:1,key:"09/27",ident:"09",fieldFt:1000},exit:{node:2,runwayId:"way/1",releaseNodeId:3,chain:[2,3]}}}}}};}
test("actual exit to mapped stand produces one on-block and parked pose, replay equivalent",()=>{
 const s=state(),b=runwayBarriers(data,o),plan=prepareProgressiveTaxiIn(ctx,s,s.tails[0],s.records[key],0,b);
 assert.ok(plan);assert.deepEqual(plan.initialPose,pose);assert.equal(plan.stand.id,stand.id);assert.equal(plan.limit.kind,"on-block");
 const mid=advanceLiveProgressiveDay(s,15000,ctx);assert.equal(mid.records[key].actual.IN,undefined);assert.ok(distance(mid.records[key].groundPreview.pose,pose)>0);
 const done=advanceLiveProgressiveDay(s,180000,ctx),r=done.records[key];assert.equal(r.status,"complete");assert.ok(r.actual.IN>0);assert.equal(r.actual.ON,-1000);assert.equal(done.tails[0].phase,"Parked");assert.equal(done.parkedStands[1].id,stand.id);assert.ok(distance(r.groundPreview.pose,park)*1852<.1);assert.equal(r.groundPreview.pose.groundSpeedKt,0);assert.deepEqual(liveRunwayIntrusion(r.groundPreview.pose,"a320neo",o,b),[]);
 assert.equal(liveLabMarkers(done,{profile,carriers:{1:"LAB"}})[0].standLabel,"G1");
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),180000,ctx),done);
});
test("no stand, wrong capacity, occupied stand or reverse-only route cannot fabricate IN",()=>{
 const s=state(),b=runwayBarriers(data,o),t=s.tails[0],r=s.records[key];
 const no={...ctx,environmentAt:at=>({wall:at,stands:{1:[]}})};
 const done=advanceLiveProgressiveDay(s,90000,no);assert.equal(done.records[key].actual.IN,undefined);assert.equal(done.tails[0].phase,"Taxi-in");
 assert.equal(prepareProgressiveTaxiIn({...ctx,environmentAt:at=>({wall:at,stands:{1:[{...stand,maxWingspanM:20}]}})},s,t,r,0,b),null);
 assert.equal(prepareProgressiveTaxiIn(ctx,s,t,r,0,b,[{id:9,modelId:"a320neo",pose:{...park,heading:180}}]),null);
 const wrong={...ctx,data:{...data,graph:{...data.graph,edges:[edge(2,3,120),{...edge(3,4,220),oneway:"-1"}]}}};
 assert.equal(prepareProgressiveTaxiIn(wrong,s,t,r,0,b),null);
});

test("arrival reservation protects a stand even before another tail reaches it",()=>{
 const s=state(),b=runwayBarriers(data,o),t=s.tails[0],r=s.records[key];
 const other={id:2,modelId:"a320neo",airportId:1,phase:"Taxi-in",flightKey:"2:0"};
 s.tails.push(other);s.records["2:0"]={aircraftId:2,routeId:2,scheduled:0,actual:{OUT:-1000,OFF:0,ON:0},groundPreview:{taxiIn:{stand}}};
 const c={...ctx,profile:{...profile,fleet:[...profile.fleet,{id:2,modelId:"a320neo",location:o,acquiredAt:0}]}};
 assert.equal(prepareProgressiveTaxiIn(c,s,t,r,0,b),null);
});
test("waiting for a stand retries at a deterministic checkpoint and starts from the same pose",()=>{
 const s=state(),c={...ctx,environmentAt:at=>({wall:at,stands:{1:at<30000?[]:[stand]},runways:{},winds:{}})};
 const mid=advanceLiveProgressiveDay(s,15000,c);assert.equal(mid.records[key].actual.IN,undefined);assert.deepEqual(mid.records[key].groundPreview.pose,pose);
 const end=advanceLiveProgressiveDay(s,240000,c);assert.equal(end.records[key].groundPreview.taxiIn.assignedAt,30000);assert.ok(end.records[key].actual.IN>30000);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),240000,c),end);
});
