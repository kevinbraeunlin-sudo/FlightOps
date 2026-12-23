import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance} from "../src/runwayPlanning.js";
import {liveGroundPath,livePose,runwayBarriers} from "../src/liveAircraftGround.js";
import {tryGroundRecoveryRoute,recoveryBlockedEdges} from "../src/groundRecoveryRouting.js";
const origin={id:1,lat:48.001,lng:10},destination={id:2,lat:48,lng:12},route={id:1,origin,destination},at=Date.UTC(2026,11,7);
const p=(x,y)=>offset(offset(origin,90,x/1852),0,y/1852);
const points={1:p(0,0),2:p(100,0),3:p(600,0),4:p(600,-300),5:p(3560,-300),6:p(100,180),7:p(600,180)};
const nodes=Object.fromEntries(Object.entries(points).map(([id,q])=>[id,{lat:q.lat,lon:q.lng}]));
const stand={id:"way/10",label:"G1",parkingVersion:2,position:points[1],heading:90,nodeId:1,accessPath:[points[1],points[2]],maxWingspanM:40};
const edge=(from,to,wayId,kind="taxiway")=>({from,to,kind,wayId,lengthM:distance(points[from],points[to])*1852,oneway:"yes"});
const baseEdges=[edge(1,2,"way/20"),edge(2,3,"way/20"),edge(3,4,"way/20"),edge(4,5,"way/30","runway")];
const altEdges=[edge(2,6,"way/21"),edge(6,7,"way/21"),edge(7,3,"way/21")];
const features=[{id:stand.id,kind:"parking_position"},{id:"way/20",kind:"taxiway",nodeIds:[1,2,3,4]},{id:"way/21",kind:"taxiway",nodeIds:[2,6,7,3]},{id:"way/30",kind:"runway",ref:"09/27",nodeIds:[4,5],geometry:[nodes[4],nodes[5]]}];
const context=(alternative=true)=>({data:{features,graph:{nodes,edges:[...baseEdges,...(alternative?altEdges:[])],positions:[{featureId:stand.id,connectedNodeIds:[1]}]}},profile:{homebase:origin},environmentAt:t=>({wall:t,winds:{},runways:{1:[{le:"09",he:"27",lePoint:points[4],hePoint:points[5],lengthFt:9700,surface:"ASP"}]}})});
const modelId="a320neo",oldPoints=[points[1],points[2],points[3],points[4],p(650,-300)],path=liveGroundPath(oldPoints,modelId,22.5);
const a={id:1,modelId,path,s:0,v:0,end:path.length,pose:livePose(path,0)},b={id:2,modelId,v:0,pose:{...p(280,0),heading:270,groundSpeedKt:0}};
const g={stage:"Taxi-out",stand,pose:a.pose,motion:{s:0,v:0},taxi:{points:oldPoints,speedKt:22.5,runwayEnd:"09",route:{directedEdges:["1:2","2:3","3:4"]}}};
test("mapped recovery blocks occupied edge and uses existing forward branch without moving the start pose",()=>{
 const ctx=context(),barriers=runwayBarriers(ctx.data,origin);
 assert.deepEqual(recoveryBlockedEdges(ctx.data,g.taxi.route.directedEdges,a,[b],origin),["2:3"]);
 const next=tryGroundRecoveryRoute(ctx,route,a,g,a,[a,b],[1,2],barriers,at);
 assert.ok(next,"verified detour should be available");
 assert.equal(next.taxi.runwayEnd,"09");assert.equal(next.taxi.route.status,"traffic-alternative");
 assert.ok(next.taxi.route.directedEdges.includes("2:6"));assert.ok(!next.taxi.route.directedEdges.includes("2:3"));
 assert.ok(distance(livePose(next.path,0),a.pose)*1852<=.001);
 assert.equal(next.motion.kind,"holding point");assert.equal(next.motion.s,0);assert.equal(next.motion.v,0);
});
test("no connected alternative means no automatic escape, never a runway shortcut",()=>{
 const ctx=context(false),barriers=runwayBarriers(ctx.data,origin);
 assert.equal(tryGroundRecoveryRoute(ctx,route,a,g,a,[a,b],[1,2],barriers,at),null);
 assert.equal(tryGroundRecoveryRoute(context(),route,a,{...g,stage:"Pushback"},a,[a,b],[1,2],barriers,at),null);
});

test("native staged forward recovery uses same-runway mapped detour and rejects missing source, wrong capacity or unverified pavement",()=>{
 const original=context(),nativeStand={...stand,id:"xp-stand/0"},rename=id=>id==="way/30"?"xp-runway/0":id===stand.id?nativeStand.id:id;
 const pack={...original.data,source:"x-plane-apt.dat",code:"MMMY",airportId:1,eligibleForProduction:false,fetchedAt:1,lat:origin.lat,lng:origin.lng,
  features:original.data.features.map(f=>({...f,id:rename(f.id),xpMaxCode:"C"})),
  graph:{...original.data.graph,edges:original.data.graph.edges.map(e=>({...e,wayId:rename(e.wayId)})),positions:[{featureId:nativeStand.id,connectedNodeIds:[1]}]}};
 const source={ident:"MMMY",runways:[{ends:[{ident:"09",coordinates:[points[4].lng,points[4].lat]},{ident:"27",coordinates:[points[5].lng,points[5].lat]}]}]};
 const ring=[p(-200,-500),p(3800,-500),p(3800,400),p(-200,400),p(-200,-500)].map(q=>[q.lng,q.lat]);
 const preview={airportId:1,pavement:[{geometry:{coordinates:[ring]}}],runways:[]};
 const staged={...g,xpStaging:true,stand:nativeStand,taxi:{...g.taxi,runwayNodeId:4,crossingPreflight:[],routingMode:"direct-without-crossing",maxTaxiSpeedKt:21}};
 const trial={status:"ready",towerTrial:true,operational:false,productionReady:false,airportId:1,code:"MMMY",fetchedAt:1,modelId,stand:nativeStand,runwayEnd:"09",taxi:staged.taxi};
 const ctx={...original,data:pack,towerEnabled:true,departureEnabled:false,landingEnabled:false,xpStagingDeparture:trial,xpRecoverySources:{1:{pack,source,preview}}};
 const run=(c,record=staged)=>tryGroundRecoveryRoute(c,route,a,record,a,[a,b],[1,2],runwayBarriers(c.data,origin),at);
 const before=JSON.stringify(staged),result=run(ctx);
 assert.ok(result,"source-pinned native detour should be available");
 assert.equal(result.taxi.runwayEnd,"09");assert.equal(result.taxi.routingMode,"verified-forward-recovery");
 assert.equal(result.taxi.maxTaxiSpeedKt,21);assert.equal(result.motion.kind,"holding point");assert.equal(result.motion.s,0);assert.equal(result.motion.v,0);
 assert.ok(result.taxi.route.directedEdges.includes("2:6"));assert.ok(!result.taxi.route.directedEdges.includes("2:3"));
 assert.ok(distance(livePose(result.path,0),a.pose)*1852<=.001);
 assert.equal(JSON.stringify(staged),before);assert.deepEqual(run(ctx),result);
 assert.equal(run({...ctx,xpRecoverySources:{}}),null);
 assert.equal(run({...ctx,data:{...pack}}),null);
 assert.equal(run({...ctx,xpStagingDeparture:{...trial,taxi:{...trial.taxi,waypointNodeIds:[2,3]}}}),null);
 assert.equal(run(ctx,{...staged,crossingContact:{controller:"Tower"}}),null);
 const small={...pack,features:pack.features.map(f=>f.id==="way/21"?{...f,xpMaxCode:"B"}:f)};
 assert.equal(run({...ctx,data:small,xpRecoverySources:{1:{pack:small,source,preview}}}),null);
 assert.equal(run({...ctx,xpRecoverySources:{1:{pack,source,preview:{...preview,pavement:[]}}}}),null);
});
