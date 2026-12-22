import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance,bearing} from "../src/runwayPlanning.js";
import {runwayBarriers,liveRunwayIntrusion,liveGroundPath} from "../src/liveAircraftGround.js";
import {prepareProgressiveTaxiIn,verifiedTaxiInLimit,taxiInLimit} from "../src/progressiveTaxiIn.js";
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

import {reserveArrivalStand} from "../src/progressiveArrivalStand.js";
test("descent reservation is sticky, excludes competing inbound aircraft and is consumed at actual IN",()=>{
 const s=state(),b=runwayBarriers(data,o),t=s.tails[0],r=s.records[key];
 t.phase="Airborne";t.airportId=null;r.groundPreview.center={remainingNm:80};
 const a=reserveArrivalStand(ctx,s,t,r,1000,b,[],"Top of descent");
 assert.equal(a.status,"Reserved");assert.equal(a.assignedAt,1000);assert.equal(a.stand.id,stand.id);r.arrivalStand=a;
 const competitor={id:2,modelId:"a320neo",airportId:null,phase:"Airborne",flightKey:"2:0"};
 s.tails.push(competitor);const other={aircraftId:2,routeId:2,scheduled:0,destinationId:1,actual:{OFF:0},groundPreview:{pose}};
 s.records["2:0"]=other;
 const c={...ctx,profile:{...profile,fleet:[...profile.fleet,{id:2,modelId:"a320neo",location:o,acquiredAt:0}]}};
 assert.equal(reserveArrivalStand(c,s,competitor,other,2000,b).status,"Pending");
 assert.deepEqual(reserveArrivalStand(ctx,s,t,r,5000,b),a);
 s.tails.pop();delete s.records["2:0"];t.phase="Taxi-in";t.airportId=1;delete r.groundPreview.center;
 const done=advanceLiveProgressiveDay(s,180000,ctx),rr=done.records[key];
 assert.equal(rr.arrivalStand.status,"Occupied");assert.equal(rr.arrivalStand.assignedAt,1000);assert.equal(rr.arrivalStand.occupiedAt,rr.actual.IN);assert.equal(rr.groundPreview.taxiIn.stand.id,stand.id);
});
test("no destination package leaves an explicit pending reservation without inventing a gate",()=>{
 const s=state(),r=s.records[key],b=runwayBarriers(data,o);r.destinationId=99;
 const a=reserveArrivalStand(ctx,s,s.tails[0],r,0,b);assert.equal(a.status,"Pending");assert.equal(a.stand,null);assert.equal(a.retryAt,60000);
});
test("actual exit rejects unreachable reserved stand and explicitly releases claim",()=>{
 const s=state(),r=s.records[key],b=runwayBarriers(data,o);
 r.arrivalStand=reserveArrivalStand(ctx,s,s.tails[0],r,0,b);
 const c={...ctx,environmentAt:at=>({wall:at,stands:{1:[]}})};
 const done=advanceLiveProgressiveDay(s,15000,c),a=done.records[key].arrivalStand;
 assert.equal(a.status,"Pending");assert.equal(a.stand,null);assert.equal(a.history[0].standId,stand.id);assert.equal(done.records[key].actual.IN,undefined);
});

import {beginCenter} from "../src/progressiveCenter.js";
test("live Center actually requests the stand at TOD before ON, with deterministic replay",()=>{
 const s=state(),t=s.tails[0],r=s.records[key];
 t.phase="Airborne";t.airportId=null;r.actual={OUT:-5000,OFF:-4000};
 const air={...offset(o,270,30),heading:90,groundSpeedKt:280,altitudeFt:10000,aglFt:9000,airborne:true};
 const h={status:"Awaiting Center",at:0,modelId:t.modelId,flightKey:key,routeId:1,actualOff:-4000,pose:air,destination:o};
 r.groundPreview={live:true,stage:"Center cruise",pose:air,departure:{stage:"Complete"},center:beginCenter(h,o,t.modelId,0)};
 assert.equal(r.arrivalStand,undefined);
 const c={...ctx,approachEnabled:false},first=advanceLiveProgressiveDay(s,1000,c),rr=first.records[key];
 assert.equal(rr.groundPreview.center.descentStartedAt,1000);assert.equal(rr.arrivalStand.trigger,"Top of descent");assert.equal(rr.arrivalStand.assignedAt,1000);assert.equal(rr.arrivalStand.status,"Reserved");assert.equal(rr.actual.ON,undefined);
 const end=advanceLiveProgressiveDay(s,180000,c);assert.equal(end.records[key].arrivalStand.assignedAt,1000);assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(first)),180000,c),end);
});

import {towerOwners,towerWakeUntil} from "../src/progressiveTower.js";
test("separate airport scopes share a clock and complete actual taxi-in independently even with identical local identifiers",()=>{
 const second={...o,id:7,icao:"TST2",lng:o.lng+2};
 const shifted=x=>JSON.parse(JSON.stringify(x),(k,v)=>k==="lng"||k==="lon"?v+2:v);
 const d2=shifted(data),s2=shifted(stand),pose2=shifted(pose),s=state(),rr=JSON.parse(JSON.stringify(s.records[key]));
 rr.aircraftId=2;rr.routeId=2;rr.destinationId=7;rr.groundPreview.pose=pose2;rr.groundPreview.landing.plan.airportId=7;rr.groundPreview.landing.routeId=2;
 s.records["2:0"]=rr;s.tails.push({...s.tails[0],id:2,airportId:7,flightKey:"2:0"});
 const p={...profile,fleet:[...profile.fleet,{id:2,modelId:"a320neo",location:second,acquiredAt:0}],routes:[route,{...route,id:2,destination:second}]};
 const c={profile:p,data,mappedAirports:[o,second],groundByAirport:{1:data,7:d2},environmentAt:at=>({wall:at,stands:{1:[stand],7:[s2]},runways:{},winds:{}})};
 const first=advanceLiveProgressiveDay(s,15000,c);assert.equal(first.cursor,15000);assert.ok(distance(first.records[key].groundPreview.pose,pose)>0);assert.ok(distance(first.records["2:0"].groundPreview.pose,pose2)>0);
 const done=advanceLiveProgressiveDay(s,180000,c);
 assert.ok(done.records[key].actual.IN>0&&done.records["2:0"].actual.IN>0);assert.equal(done.tails[1].airportId,7);assert.equal(done.parkedStands[2].id,stand.id);
 assert.equal(liveLabMarkers(done,{profile:p,mappedAirports:[o,second],carriers:{1:"DLH",2:"KLM"}}).length,2);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(first)),180000,c),done);
});
test("physical runway identifiers and wake histories are scoped to airport IDs",()=>{
 const a={key:"09/27",airportId:1,modelId:"a380-800",shapes:[]},b={...a,airportId:7},s={tails:[],records:{x:{aircraftId:1,originId:1,groundPreview:{tower:{plan:a,stage:"Takeoff",offAt:1000}}},y:{aircraftId:2,originId:7,groundPreview:{tower:{plan:b,stage:"Handoff",offAt:5000}}}}};
 assert.deepEqual(towerOwners(s,1).map(o=>o.id),[1]);assert.equal(towerOwners(s,7).length,0);
 assert.equal(towerWakeUntil(s,a,"a320neo"),181000);assert.equal(towerWakeUntil(s,b,"a320neo"),185000);
});

import {canonicalizeLabAirports,activationDemands,activateDueAirports,activationDepartureWait,ACTIVATION_RETRY_MS} from "../src/airportActivation.js";
test("route airport activation uses real catalogue IDs rather than fixture aliases",()=>{
 const remote={...o,id:9000000,icao:"TEST"},real={...o,id:7,icao:"TEST",scheduled:true,elevationFt:1000};
 const sc={profile:{...profile,homebase:{...o,id:1},routes:[{...route,destination:remote}],fleet:[{...profile.fleet[0],location:remote}]}};
 const c=canonicalizeLabAirports(sc,{...o,scheduled:true},{TEST:{airport:real}});
 assert.equal(c.profile.routes[0].destination.id,7);assert.equal(c.profile.fleet[0].location.id,7);assert.equal(sc.profile.routes[0].destination.id,9000000);
});
test("due airport requests ignore camera, failures retry without changing unrelated world state",async()=>{
 const s=state(),a={...o,id:7,icao:"TST2",scheduled:true},r=s.records[key];
 const sc={dynamicActivation:true,mappedAirports:[o],profile:{...profile,routes:[{...route,origin:o,destination:a}]}};
 r.originId=o.id;r.destinationId=a.id;r.scheduled=1000;r.actual={};s.tails[0].phase="Ready for departure";s.tails[0].airportId=o.id;
 const env={ground:{},runways:{},stands:{},wall:0};
 assert.deepEqual(activationDemands(s,sc).map(d=>d.airport.id),[7]);
 let calls=0;const loader=async()=>{calls++;throw Object.assign(Error("Not published"),{unavailable:true});};
 assert.equal(await activateDueAirports(s,sc,env,loader),false);
 assert.equal(s.airportActivation[7].status,"Not published");assert.equal(s.airportActivation[7].retryAt,ACTIVATION_RETRY_MS);
 assert.equal(s.cursor,0);assert.deepEqual(r.actual,{});assert.equal(activationDepartureWait(s,r,s.tails[0],new Map([[o.id,{}]])),"Destination airport package not active");
 s.cursor=300000;await activateDueAirports(s,sc,env,loader);assert.equal(calls,1);
 s.cursor=ACTIVATION_RETRY_MS;await activateDueAirports(s,sc,env,loader);assert.equal(calls,2);
});
test("developer activation installs verified geometry without resetting the world clock",async()=>{
 const second={...o,id:7,icao:"TST2",scheduled:true,elevationFt:1000},s=state(),r=s.records[key];
 const sc={dynamicActivation:true,mappedAirports:[o],profile:{...profile,routes:[{...route,origin:o,destination:second}]}};
 r.originId=1;r.destinationId=7;r.scheduled=0;r.actual={};s.tails[0].phase="Ready for departure";
 const env={ground:{},runways:{},stands:{},wall:0};
 const g={...data,airportId:7};
 const result=await activateDueAirports(s,sc,env,async()=>({ground:g,runways:[{le:"09",he:"27"}]}));
 assert.equal(result,true,JSON.stringify(s.airportActivation));assert.equal(s.cursor,0);assert.equal(env.ground[7],g);assert.equal(sc.mappedAirports[1].id,7);assert.equal(s.airportActivation[7].status,"Active");assert.deepEqual(r.actual,{});
});

import {ACTUAL_TURNAROUND} from "../src/progressiveLifecycle.js";
import {defaultGroundProfile} from "../src/groundTiming.js";
test("actual mapped taxi-in links next duty to actual arrival and preserves gate during handling",()=>{
 const s=state(),t=s.tails[0],r=s.records[key],next={routeId:2,number:"102",aircraftId:1,scheduled:7200000,originId:1,destinationId:2,estimatedArrival:10800000};
 s.turnaroundMode=ACTUAL_TURNAROUND;t.profile=defaultGroundProfile("a320neo");t.duties=[{...r},next];s.records["2:7200000"]={...next,status:"planned",actual:{}};
 const c={...ctx,profile:{...profile,routes:[route,{id:2,origin:o,destination:route.origin}]}};
 const landed=advanceLiveProgressiveDay(s,180000,c),incoming=landed.records[key],outgoing=landed.records["2:7200000"];
 assert.ok(incoming.actual.IN>0);assert.equal(landed.tails[0].flightKey,"2:7200000");assert.equal(outgoing.turnaround.onBlockAt,incoming.actual.IN);assert.equal(outgoing.turnaround.tasks.find(x=>x.id==="deboard").start,incoming.actual.IN);
 assert.equal(landed.parkedStands[1].id,stand.id);assert.equal(incoming.arrivalStand.status,"Occupied");assert.deepEqual(outgoing.actual,{});
 const mid=advanceLiveProgressiveDay(landed,3600000,c);assert.equal(mid.tails[0].phase,"Parked");assert.equal(mid.parkedStands[1].id,stand.id);assert.deepEqual(mid.records["2:7200000"].actual,{});
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(landed)),3600000,c),mid);
});

import {livePose,stepLiveGround,joinLiveGroundPaths} from "../src/liveAircraftGround.js";
import {liveGroundPreviewPath} from "../src/liveGroundPreviewPath.js";
import {prepareRollingTaxiIn} from "../src/progressiveTaxiIn.js";
test("rolling exit joins taxi-in at actual speed and replays without an artificial intermediate stop",()=>{
 const s=state(),r=s.records[key],g=r.groundPreview,b=runwayBarriers(data,o),t=s.tails[0],begin=p(180,90,runwayNode);
 const path=liveGroundPath([begin,release],"a320neo",25);
 path.parts[0].p.cap=35*.514444;
 const v=10;g.pose={...livePose(path,0,v),altitudeFt:1000,aglFt:0,airborne:false};
 g.landing={...g.landing,stage:"Runway clear",lastAt:0,exit:{...g.landing.exit,path,modelId:t.modelId,highSpeed:true}};
 g.stage="Runway clear · Ground";g.motion={s:0,v,end:path.length,kind:"exit ground",complete:false};
 const plan=prepareRollingTaxiIn(ctx,s,t,r,0,b);
 assert.ok(plan);assert.equal(plan.motionStart.v,v);assert.equal(plan.motionStart.s,0);assert.equal(plan.exitPrefix,true);
 const first=advanceLiveProgressiveDay(s,1000,ctx),a=first.records[key].groundPreview;
 assert.ok(a.taxiIn?.exitPrefix);assert.equal(a.landing.stage,"Vacated");assert.ok(a.pose.groundSpeedKt>0);assert.ok(distance(a.pose,g.pose)>0);
 const restored=JSON.parse(JSON.stringify(first));assert.deepEqual(liveGroundPreviewPath(restored.tails[0],restored.records[key].groundPreview),liveGroundPreviewPath(first.tails[0],a));
 const mid=advanceLiveProgressiveDay(first,8000,ctx);assert.ok(mid.records[key].groundPreview.motion.s>path.length);assert.ok(mid.records[key].groundPreview.pose.groundSpeedKt>0);
 const done=advanceLiveProgressiveDay(mid,180000,ctx);assert.ok(done.records[key].actual.IN>0);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(mid)),180000,ctx),done);
});
test("exit path junction rounds a forward turn, retains actual motion and applies lower taxi caps",()=>{
 const a=p(90,500),b=p(90,300,a),c=p(135,300,b),prefix=liveGroundPath([a,b],"a320neo",25),suffix=liveGroundPath([b,c],"a320neo",25);
 prefix.parts[0].p.cap=35*.514444;prefix.kin.straightKt=35;
 const path=joinLiveGroundPaths(prefix,suffix);assert.ok(path);assert.ok(path.parts.some(row=>row.p.control));
 let q={id:1,modelId:"a320neo",path,s:0,v:15,end:path.length,pose:livePose(path,0,15)};
 let crossed=false;
 for(let i=0;i<200&&!q.complete;i++){q=stepLiveGround([q],o)[0];if(q.s>prefix.length&&q.s<prefix.length+80){crossed=true;assert.ok(q.v>0);}}
 assert.ok(crossed);assert.ok(q.complete);assert.equal(q.v,0);
});

// A graph route that only grazes a protected runway and returns to the
// original side must not be assigned as a usable arrival path.
test("arrival preflight rejects same-side runway intrusion while retaining valid crossings",()=>{
 const pt=(x,y)=>p(0,y,p(90,x)),f={kind:"runway",ref:"09/27",geometry:[pt(-1500,0),pt(1500,0)].map(coord)},barriers=runwayBarriers({features:[f]},o);
 const straight=liveGroundPath([pt(0,-200),pt(0,200)],"a320neo",22.5);
 const valid=verifiedTaxiInLimit(straight,barriers,o);
 assert.equal(valid.kind,"runway crossing required");
 assert.deepEqual(valid,taxiInLimit(straight,barriers,o));
 const grazing=liveGroundPath([pt(0,-200),pt(0,-50),pt(160,-50),pt(160,-200)],"a320neo",22.5);
 assert.equal(taxiInLimit(grazing,barriers,o).kind,"runway crossing required");
 assert.equal(verifiedTaxiInLimit(grazing,barriers,o),null);
 const clear=liveGroundPath([pt(0,-200),pt(300,-200)],"a320neo",22.5);
 assert.equal(verifiedTaxiInLimit(clear,barriers,o).kind,"on-block");
});

import {arrivalReservationDue,ARRIVAL_RESERVATION_LEAD_MS,ARRIVAL_RESERVATION_PLANNING_BUFFER_MS} from "../src/progressiveArrivalStand.js";
test("arrival gate planning targets twenty minutes before landing with five minute forecast buffer",()=>{
 const now=1000000,MIN=60000,flight={actual:{OFF:now-600000},estimatedArrival:now+50*MIN};
 assert.equal(ARRIVAL_RESERVATION_LEAD_MS,20*MIN);
 assert.equal(ARRIVAL_RESERVATION_PLANNING_BUFFER_MS,5*MIN);
 assert.equal(arrivalReservationDue(flight,now,{groundSpeedKt:360},{remainingNm:156}),false);
 assert.equal(arrivalReservationDue(flight,now,{groundSpeedKt:360},{remainingNm:150}),true);
 assert.equal(arrivalReservationDue({...flight,estimatedArrival:now+25*MIN},now,null,null),true);
 assert.equal(arrivalReservationDue({...flight,actual:{ON:now}},now,{groundSpeedKt:360},{remainingNm:0}),false);
 assert.equal(arrivalReservationDue({actual:{}},now,null,null),false);
});

test("live Center may reserve a mapped free stand before descent, without fabricating arrival",()=>{
 const s=state(),t=s.tails[0],r=s.records[key];
 t.phase="Airborne";t.airportId=null;r.actual={OUT:-5000,OFF:-4000};r.estimatedArrival=50*60000;
 const air={...offset(o,270,100),heading:90,groundSpeedKt:360,altitudeFt:10000,aglFt:9000,airborne:true};
 const h={status:"Awaiting Center",at:0,modelId:t.modelId,flightKey:key,routeId:1,actualOff:-4000,pose:air,destination:o};
 r.groundPreview={live:true,stage:"Center cruise",pose:air,departure:{stage:"Complete"},center:beginCenter(h,o,t.modelId,0)};
 const c={...ctx,approachEnabled:false},first=advanceLiveProgressiveDay(s,1000,c),rr=first.records[key];
 assert.equal(rr.groundPreview.center.descentStartedAt,null);
 assert.equal(rr.arrivalStand.trigger,"Early arrival planning");
 assert.equal(rr.arrivalStand.status,"Reserved");
 assert.equal(rr.actual.ON,undefined);assert.equal(rr.actual.IN,undefined);
 assert.deepEqual(advanceLiveProgressiveDay(JSON.parse(JSON.stringify(first)),2000,c),advanceLiveProgressiveDay(s,2000,c));
});

test("integrated reservation rejects graph-only stand and accepts only a verified plan, revalidates without moving aircraft",()=>{
 const s=state(),t=s.tails[0],r=s.records[key],b=runwayBarriers(data,o);
 t.phase="Airborne";t.airportId=null;r.actual={OUT:-5000,OFF:-4000};
 const before=JSON.stringify(s),blocked=reserveArrivalStand(ctx,s,t,r,1000,b,[],"Early arrival planning",null,()=>null);
 assert.equal(blocked.status,"Pending");assert.equal(blocked.stand,null);assert.equal(JSON.stringify(s),before);
 const make=runwayEnd=>candidate=>({version:1,standId:candidate.id,runwayEnd,releaseNodeId:3,taxiPoints:[release,junction,park]});
 const a=reserveArrivalStand(ctx,s,t,r,1000,b,[],"Early arrival planning",null,make("09"));
 assert.equal(a.status,"Reserved");assert.equal(a.arrivalPlan.standId,stand.id);assert.equal(a.assignedAt,1000);
 r.arrivalStand=a;
 const revised=reserveArrivalStand(ctx,s,t,r,2000,b,[],"Approach",null,make("27"));
 assert.equal(revised.assignedAt,1000);assert.equal(revised.arrivalPlan.runwayEnd,"27");
 r.arrivalStand=revised;
 const lost=reserveArrivalStand(ctx,s,t,r,3000,b,[],"Approach",null,()=>null);
 assert.equal(lost.status,"Pending");assert.equal(lost.history.at(-1).standId,stand.id);
 assert.equal(r.actual.ON,undefined);assert.equal(r.actual.IN,undefined);
});
import {predictedArrivalTaxiPlan,predictedArrivalTaxiDistance} from "../src/progressiveTaxiIn.js";
test("physical arrival forecast and actual stopped taxi-in share the same route",()=>{
 const s=state(),t=s.tails[0],r=s.records[key],b=runwayBarriers(data,o),e=r.groundPreview.landing.exit;
 const plan=predictedArrivalTaxiPlan(ctx,t,r,e,pose,b,stand);
 assert.ok(plan);assert.equal(plan.handoff,"stopped");
 assert.equal(plan.distanceM,predictedArrivalTaxiDistance(ctx,t,r,e,pose,b,stand));
 assert.deepEqual(plan.points,prepareProgressiveTaxiIn(ctx,s,t,r,0,b).points);
 assert.equal(predictedArrivalTaxiPlan(ctx,t,r,e,{...pose,heading:0},b,stand),null);
});
