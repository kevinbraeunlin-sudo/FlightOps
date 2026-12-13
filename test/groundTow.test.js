import test from "node:test";
import assert from "node:assert/strict";
import {groundVehicleMarker} from "../src/groundVehicleMap.js";
import {offset,distance} from "../src/runwayPlanning.js";
import {planTowRoute,prepareGroundTow,beginGroundTow,advanceGroundTow} from "../src/groundTow.js";
import {livePose,liveShape,liveShapesConflict,stepLiveGround,liveSweep,liveStoppingShapes} from "../src/liveAircraftGround.js";
const origin={lat:48.35,lng:11.78},p=(a,h,m)=>offset(a,h,m/1852),j=origin,left=p(j,270,120),right=p(j,90,600),sourcePoint=p(j,0,80),targetPoint=p(right,0,80),coords=q=>({lat:q.lat,lon:q.lng});
const source={id:"way/101",label:"101",position:sourcePoint,heading:0,accessPath:[sourcePoint,j],nodeId:1,standCode:"C",requiresPushback:true},target={id:"way/102",label:"102",position:targetPoint,heading:0,accessPath:[targetPoint,right],nodeId:3,standCode:"C"};
const rw=p(j,180,1200),rwEnd=p(rw,90,2000);
const data={icao:"EDDM",features:[{id:source.id,kind:"parking_position"},{id:target.id,kind:"parking_position"},{id:"way/201",kind:"runway",ref:"08/26",nodeIds:[5,6],geometry:[coords(rw),coords(rwEnd)]}],graph:{nodes:{1:coords(j),2:coords(left),3:coords(right),5:coords(rw),6:coords(rwEnd)},edges:[{from:1,to:2,kind:"taxiway",lengthM:120},{from:1,to:3,kind:"taxiway",lengthM:600}]}};
const profile={fleet:[{id:1,modelId:"a320neo"},{id:2,modelId:"a320neo"}]},gateState={occupied:[{airportId:1,aircraftId:1,stand:source}],reservations:[]};
const req={data,airportId:1,profile,aircraftId:1,targetStandId:target.id,stands:[source,target],gateState,origin};
test("mapped towing uses pushback, 15kt forward cap and exact stand parking pose",()=>{
 const preview=prepareGroundTow(req);assert.equal(preview.status,"Planned",preview.reason);assert.equal(preview.plan.paths.length,2);
 assert.equal(gateState.occupied[0].stand,source);assert.equal(gateState.reservations.length,0);
 let tow=beginGroundTow(preview),peak=0,blockerSeen=false,blocker=null;
 for(let i=0;i<900&&tow.stage!=="Complete";i++){
  if(tow.leg===1&&!blockerSeen&&!blocker)blocker={id:2,modelId:"a320neo",pose:livePose(tow.vehicle.path,300)};
  if(tow.stage==="Holding"){blockerSeen=true;blocker=null;}
  const traffic=blocker?[tow.vehicle,blocker]:[tow.vehicle],next=stepLiveGround(traffic,origin).find(v=>v.id===1);
  if(blocker)assert.ok(!liveShapesConflict([liveShape(next.pose,next.modelId,origin)],[liveShape(blocker.pose,blocker.modelId,origin)]));
  peak=Math.max(peak,next.pose.groundSpeedKt);
  assert.ok(next.pose.groundSpeedKt<=(tow.vehicle.path.reverse?4:15)+1e-6);
  tow=advanceGroundTow(tow,next);
 }
 assert.equal(tow.stage,"Complete");assert.ok(blockerSeen);assert.ok(peak>10&&peak<=15+1e-6);
 assert.ok(distance(tow.vehicle.pose,target.position)*1852<.2);assert.ok(Math.abs((tow.vehicle.pose.heading-target.heading+540)%360-180)<2);
});
test("reject occupied, reserved, incompatible, wrong-airport and unconnected destinations",()=>{
 for(const field of ["occupied","reservations"]){
  const g={...gateState,[field]:[...gateState[field],{airportId:1,aircraftId:2,stand:target}]};
  assert.equal(prepareGroundTow({...req,gateState:g}).status,"Unavailable");
 }
 assert.equal(prepareGroundTow({...req,airportId:2}).status,"Unavailable");
 assert.equal(prepareGroundTow({...req,stands:[source,{...target,standCode:"B"}]}).status,"Unavailable");
 assert.equal(prepareGroundTow({...req,data:{...data,graph:{...data.graph,edges:[data.graph.edges[0]]}}}).status,"Unavailable");
 assert.equal(planTowRoute({...data,graph:{...data.graph,edges:[data.graph.edges[0],{...data.graph.edges[1],oneway:"-1"}]}},"a320neo",source,target,origin),null);
 assert.equal(planTowRoute({...data,features:data.features.slice(0,2)},"a320neo",source,target,origin),null);
 const crossing={...data,features:[...data.features.slice(0,2),{...data.features[2],geometry:[coords(p(j,90,300)),coords(p(p(j,90,300),180,1000))]}]};
 assert.equal(planTowRoute(crossing,"a320neo",source,target,origin),null);
});

import {requestPoeGroundTow,towAvailable,towReservations,validateTowLifecycle} from "../src/poeGroundTow.js";
import {advanceLiveProgressiveDay,liveLabMarkers} from "../src/progressiveLiveLab.js";
import {createLifecycle,restoreLifecycle,ACTUAL_TURNAROUND} from "../src/progressiveLifecycle.js";
import {projectedTrialTails} from "../src/rollingAirlineTrial.js";
import {arrivalStandClaims} from "../src/progressiveArrivalStand.js";
test("authoritative POE tow reserves both stands, moves in shared loop, survives JSON reload, and completes without flight records",()=>{
 const at=Date.UTC(2026,11,11),airport={...origin,id:1,icao:"EDDM",elevationFt:1487},canonical=s=>({...s,remote:true,maxWingspanM:null,parkingVersion:2});
 const start=canonical(source),end=canonical(target),p={...profile,homebase:airport,fleet:[{id:1,modelId:"a320neo",acquiredAt:at,location:airport}],routes:[],airlineIcao:"DLH"};
 const scenario={profile:p,mappedAirports:[airport],carriers:{1:"DLH"}},l=createLifecycle(p,{version:1,from:at,rows:[]},at);
 l.initialStands={1:start};l.groundMode="live-outbound";l.turnaroundMode=ACTUAL_TURNAROUND;
 const env={ground:{1:data},stands:{1:[start,end]}};
 const order={aircraftId:1,airportId:1,standId:end.id,confirmed:true};
 const runtime=requestPoeGroundTow({scenario,lifecycle:l},env,order);
 let s=runtime.lifecycle;assert.equal(s.tails[0].phase,"Ground movement");assert.equal(s.groundTows[1].tugId,"GSE:1:tld_tpx_100_e");assert.equal(s.groundTugs[s.groundTows[1].tugId].assignedAircraftId,1);assert.equal(towAvailable(s,s.tails[0]),false);assert.equal(projectedTrialTails(s).length,0);
 assert.equal(towReservations(s)[0].stand.id,end.id);assert.equal(arrivalStandClaims(s,{id:2},1).reservations[0].stand.id,end.id);
 assert.equal(s.parkedStands[1].id,start.id);assert.throws(()=>requestPoeGroundTow(runtime,env,order));
 const ctx={profile:p,data,mappedAirports:[airport],groundByAirport:{1:data},dynamicActivation:true,environmentAt:()=>env};
 s=advanceLiveProgressiveDay(s,at+30000,ctx);assert.equal(s.groundTows[1].stage,"Coupling tug");assert.equal(s.groundTows[1].s,0);assert.equal(liveLabMarkers(s,scenario)[0].towEngagement,1);
 s=advanceLiveProgressiveDay(s,at+180000,ctx);assert.ok(s.groundTows[1]);assert.ok(distance(liveLabMarkers(s,scenario)[0],start.position)*1852>1);assert.ok(Number.isFinite(liveLabMarkers(s,scenario)[0].towTugHeading));
 const held={...s,groundTows:{...s.groundTows,1:{...s.groundTows[1],stage:"Holding",blocker:2}}};
 const holdMarker=liveLabMarkers(held,scenario)[0];assert.equal(holdMarker.groundTowActive,true);assert.ok(groundVehicleMarker(holdMarker));assert.equal(holdMarker.towBlockerRegistration,"2");
 const restored=validateTowLifecycle(restoreLifecycle(JSON.parse(JSON.stringify(s))));
 const final=advanceLiveProgressiveDay(restored,at+900000,ctx);
 assert.equal(final.tails[0].phase,"Parked");assert.equal(final.parkedStands[1].id,end.id);assert.equal(towReservations(final).length,0);assert.equal(Object.keys(final.records).length,0);
 assert.equal(final.groundTowHistory.length,1);assert.equal(final.groundTowHistory[0].tugId,"GSE:1:tld_tpx_100_e");assert.equal(final.groundTugs["GSE:1:tld_tpx_100_e"].assignedAircraftId,null);assert.ok(final.groundTugs["GSE:1:tld_tpx_100_e"].lastCompletedAt>at);assert.equal(towAvailable(final,final.tails[0]),true);
 assert.equal(l.parkedStands,undefined);assert.equal(l.tails[0].phase,"Parked");
});

import {requestLegacyGroundTow,validateLegacyTows,legacyTowReservations} from "../src/legacyGroundTow.js";
import {advanceDispatch,dispatchView,needsDispatchSync} from "../src/dispatcher.js";
test("legacy normal-map stand order uses actual shared tow, never instant assignment, and resumes saved state",()=>{
 const at=Date.UTC(2026,11,11),airport={...origin,id:1,icao:"EDDM",ident:"EDDM",iata:"MUC",elevationFt:1487},canonical=s=>({...s,remote:true,maxWingspanM:null,parkingVersion:2});
 const start=canonical(source),end=canonical(target),p={...profile,homebase:airport,fleet:[{id:1,registration:"D-TEST",modelId:"a320neo",acquiredAt:at,location:airport}],routes:[],airlineIcao:"DLH"};
 const d={startedAt:at,cursor:at,tails:[{id:1,location:airport,readyAt:at,last:null}],flights:[],gateState:{occupied:[{aircraftId:1,airportId:1,stand:start}],reservations:[]}};
 const env={ground:{1:data},stands:{1:[start,end]}},order={aircraftId:1,airportId:1,standId:end.id,confirmed:true};
 const requested=requestLegacyGroundTow(p,d,env,order);
 assert.equal(d.groundTows,undefined);assert.equal(requested.groundTows[1].stage,"Coupling tug");
 assert.equal(requested.gateState.occupied[0].stand.id,start.id);assert.equal(legacyTowReservations(requested)[0].stand.id,end.id);
 assert.equal(needsDispatchSync({...p,dispatch:requested},at+1000),true);
 assert.throws(()=>requestLegacyGroundTow(p,requested,env,order),/already assigned/);
 assert.throws(()=>requestLegacyGroundTow(p,{...d,flights:[{aircraftId:1,origin:airport,destination:airport,arrival:at+60000}]},env,order),/quiet airport/);
 const docking=advanceDispatch(p,requested,at+6000,env);assert.equal(docking.groundTows[1].stage,"Coupling tug");assert.equal(dispatchView({...p,dispatch:docking},docking.cursor,docking).markers[0].towEngagement,.5);
 const early=advanceDispatch(p,requested,at+30000,env);assert.equal(early.groundTows[1].stage,"Coupling tug");
 const mid=advanceDispatch(p,early,at+180000,env);assert.ok(mid.groundTows[1]);assert.equal(mid.gateState.occupied[0].stand.id,start.id);
 const marker=dispatchView({...p,dispatch:mid},mid.cursor,mid).markers[0];
 assert.ok(distance(marker,start.position)*1852>1);assert.equal(marker.groundTowActive,true);assert.ok(Number.isFinite(marker.towTugHeading));
 // Missing data must not fabricate a new pose or release either stand.
 const frozen=advanceDispatch(p,mid,mid.cursor+1000,{ground:{},stands:{1:[start,end]}});
 assert.deepEqual(frozen.groundTows[1].pose,mid.groundTows[1].pose);
 assert.equal(frozen.groundTows[1].stepAt,mid.groundTows[1].stepAt);
 assert.match(frozen.groundTows[1].towHoldReason,/infrastructure unavailable/);
 assert.equal(legacyTowReservations(frozen)[0].stand.id,end.id);
 const resumed=advanceDispatch(p,frozen,mid.cursor+2000,env);
 assert.equal(resumed.groundTows[1].towHoldReason?.startsWith("Tow paused:")??false,false);
 const reloaded=JSON.parse(JSON.stringify(mid));reloaded.groundTows=validateLegacyTows(reloaded.groundTows,reloaded,p.fleet);
 const final=advanceDispatch(p,reloaded,at+900000,env);
 assert.equal(final.groundTows,undefined);assert.equal(final.gateState.occupied[0].stand.id,end.id);assert.equal(final.flights.length,0);
 assert.equal(dispatchView({...p,dispatch:final},final.cursor,final).markers[0].phase,"Parked");
 assert.deepEqual(final,advanceDispatch(p,mid,at+900000,env));
});

test("legacy simultaneous A320neo and A380 stand transfers share a tick and retain independent reservations",()=>{
 const at=Date.UTC(2026,11,11),airport={...origin,id:1,icao:"EDDM",ident:"EDDM",iata:"MUC",elevationFt:1487};
 const shift=q=>p(q,0,1500),canonical=(s,code="C")=>({...s,standCode:code,remote:true,maxWingspanM:null,parkingVersion:2});
 const start=canonical(source),end=canonical(target),start2=canonical({...source,id:"way/103",label:"103",nodeId:11,position:shift(source.position),accessPath:[shift(source.position),shift(j)]},"F"),end2=canonical({...target,id:"way/104",label:"104",nodeId:13,position:shift(target.position),accessPath:[shift(target.position),shift(right)]},"F");
 const d2={...data,features:[...data.features,{id:start2.id,kind:"parking_position"},{id:end2.id,kind:"parking_position"}],graph:{nodes:{...data.graph.nodes,11:coords(shift(j)),12:coords(shift(left)),13:coords(shift(right))},edges:[...data.graph.edges,{from:11,to:12,kind:"taxiway",lengthM:120},{from:11,to:13,kind:"taxiway",lengthM:600}]}};
 const p2={...profile,homebase:airport,fleet:[{id:1,registration:"D-TEST",modelId:"a320neo",acquiredAt:at,location:airport},{id:2,registration:"D-AIMA",modelId:"a380-800",acquiredAt:at,location:airport}],routes:[],airlineIcao:"DLH"};
 const d={startedAt:at,cursor:at,tails:p2.fleet.map(a=>({id:a.id,location:airport,readyAt:at,last:null})),flights:[],gateState:{occupied:[{aircraftId:1,airportId:1,stand:start},{aircraftId:2,airportId:1,stand:start2}],reservations:[]}};
 const env={ground:{1:d2},stands:{1:[start,end,start2,end2]}};
 const one=requestLegacyGroundTow(p2,d,env,{aircraftId:1,airportId:1,standId:end.id,confirmed:true});
 assert.equal(dispatchView({...p2,dispatch:one},at,one).tails.find(t=>t.id===2).towAvailable,true);
 const two=requestLegacyGroundTow(p2,one,env,{aircraftId:2,airportId:1,standId:end2.id,confirmed:true});
 assert.equal(legacyTowReservations(two).length,2);
 const mid=advanceDispatch(p2,two,at+180000,env);assert.equal(Object.keys(mid.groundTows).length,2);
 for(const id of [1,2])assert.ok(distance(mid.groundTows[id].pose,d.gateState.occupied[id-1].stand.position)*1852>1);
 const restored=JSON.parse(JSON.stringify(mid));restored.groundTows=validateLegacyTows(restored.groundTows,restored,p2.fleet);
 const final=advanceDispatch(p2,restored,at+1200000,env);
 assert.equal(final.groundTows,undefined);assert.equal(final.gateState.occupied.find(o=>o.aircraftId===1).stand.id,end.id);assert.equal(final.gateState.occupied.find(o=>o.aircraftId===2).stand.id,end2.id);
 assert.deepEqual(final,advanceDispatch(p2,mid,at+1200000,env));
});

test("A380 explicit gate configuration approves unknown capacity, not known smaller limits",()=>{
 const at=Date.UTC(2026,11,11),airport={...origin,id:1,icao:"EDDM",ident:"EDDM",iata:"MUC",elevationFt:1487};
 const canonical=s=>({...s,remote:true,maxWingspanM:null,parkingVersion:2});
 const start=canonical({...source,standCode:"F"}),end=canonical({...target,standCode:undefined});
 const p={...profile,homebase:airport,fleet:[{id:1,registration:"D-AIMA",modelId:"a380-800",acquiredAt:at,location:airport}],routes:[],airlineIcao:"DLH",airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],aircraftGateRules:[{modelId:"a380-800",standIds:[start.id,end.id]}]}]};
 const d={startedAt:at,cursor:at,tails:[{id:1,location:airport,readyAt:at,last:null}],flights:[],gateState:{occupied:[{aircraftId:1,airportId:1,stand:start}],reservations:[]}};
 const env={ground:{1:data},stands:{1:[start,end]}},order={airportId:1,aircraftId:1,standId:end.id,confirmed:true};
 const unconfigured={...p,airportPreferences:[]};
 assert.throws(()=>requestLegacyGroundTow(unconfigured,d,env,order),/capacity is unverified/);
 assert.throws(()=>requestLegacyGroundTow(p,d,{...env,stands:{1:[start,{...end,standCode:"E"}]}},order),/capacity is too small/);
 assert.throws(()=>requestLegacyGroundTow(p,d,{...env,stands:{1:[start,{...end,maxWingspanM:65}]}},order),/capacity is too small/);
 const j=requestLegacyGroundTow(p,d,env,order);
 assert.equal(j.groundTows[1].plan.target.standCode,undefined);
 const mid=advanceDispatch(p,j,at+180000,env);assert.ok(mid.groundTows[1]);assert.ok(distance(mid.groundTows[1].pose,start.position)*1852>1);
 const restored=JSON.parse(JSON.stringify(mid));restored.groundTows=validateLegacyTows(restored.groundTows,restored,p.fleet);
 const final=advanceDispatch(p,restored,at+1200000,env);
 assert.equal(final.groundTows,undefined);assert.equal(final.gateState.occupied[0].stand.id,end.id);
 const l=createLifecycle(p,{version:1,from:at,rows:[]},at);l.initialStands={1:start};l.groundMode="live-outbound";l.turnaroundMode=ACTUAL_TURNAROUND;
 const scenario={profile:p,mappedAirports:[airport],carriers:{1:"DLH"}},runtime=requestPoeGroundTow({scenario,lifecycle:l},env,order);
 const ctx={profile:p,data,mappedAirports:[airport],groundByAirport:{1:data},dynamicActivation:true,environmentAt:()=>env};
 const moved=advanceLiveProgressiveDay(runtime.lifecycle,at+180000,ctx);assert.ok(distance(moved.groundTows[1].pose,start.position)*1852>1);
 const done=advanceLiveProgressiveDay(validateTowLifecycle(restoreLifecycle(JSON.parse(JSON.stringify(moved)))),at+1200000,ctx);
 assert.equal(done.parkedStands[1].id,end.id);assert.equal(towReservations(done).length,0);
});

import {standTypeCompatibility} from "../src/gatePlanning.js";
import {getAircraft} from "../src/aircraft.js";
import {planTowRoutes,revalidateTowPlan} from "../src/groundTow.js";
test("type gate decision is identical for CRJ, all 787 variants and A380, without inventing capacity",()=>{
 for(const modelId of ["crj-900","a320neo","787-8","787-9","787-10","a380-800"]){
  const a=getAircraft(modelId);assert.ok(a,modelId);
  const unknown={...target,standCode:undefined,maxWingspanM:null};
  const p={fleet:[{id:1,modelId}],airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],aircraftGateRules:[{modelId,standIds:[target.id]}]}]};
  assert.deepEqual(standTypeCompatibility(p,1,modelId,unknown),{ok:true,reason:"configured for aircraft type",configured:true});
  assert.equal(standTypeCompatibility(p,1,modelId,{...unknown,id:"way/999"}).reason,"not configured");
  assert.equal(standTypeCompatibility(p,1,modelId,{...unknown,maxWingspanM:a.wingspanM-1}).reason,"capacity too small");
  const result=prepareGroundTow({...req,profile:p,stands:[source,unknown]});
  assert.equal(result.status,"Planned",modelId+": "+result.reason);
  assert.ok(revalidateTowPlan(data,result.plan,origin,true));
 }
});
test("attached tug protection contains the physical tractor even at full stand-off and both turn directions",()=>{
 for(const modelId of ["crj-900","a320neo","a350-900","a380-800"]){
  const path=planTowRoute(data,modelId,{...source,standCode:"F"},{...target,standCode:"F"},origin)?.paths[1];assert.ok(path,modelId);
  for(const s of [0,path.length/2,path.length]){
   const pose=livePose(path,s),plain=liveShape(pose,modelId,origin),combined=liveShape(pose,modelId,origin,true);
   assert.equal(combined.halfWidth,plain.halfWidth);
   assert.ok(combined.halfLength>plain.halfLength);
   assert.ok(Math.abs((combined.x-plain.x)*plain.u.x+(combined.y-plain.y)*plain.u.y-(combined.halfLength-plain.halfLength))<1e-6);
   for(const engagement of [0,.5,1])for(const turn of [-45,0,45]){
    const tug=groundVehicleMarker({id:1,modelId,...pose,phase:"Under tow",groundTowActive:true,towEngagement:engagement,towTugHeading:pose.heading+turn});
    const tractor=liveShape(tug,"gse:"+tug.vehicleId,origin);
    // Compare the unbuffered physical vehicle with the buffered combined box.
    for(const i of [-1,1])for(const k of [-1,1]){
     const x=tractor.x+i*(tractor.halfLength-5)*tractor.u.x+k*(tractor.halfWidth-5)*tractor.v.x-combined.x,y=tractor.y+i*(tractor.halfLength-5)*tractor.u.y+k*(tractor.halfWidth-5)*tractor.v.y-combined.y;
     assert.ok(Math.abs(x*combined.u.x+y*combined.u.y)<=combined.halfLength+.05,modelId);
     assert.ok(Math.abs(x*combined.v.x+y*combined.v.y)<=combined.halfWidth+.05,modelId);
    }
   }
   assert.deepEqual(liveStoppingShapes({pose,modelId,towAttached:true},origin),[combined]);
  }
 }
});
test("all four tug classes complete mapped pushback and tow with bounded speed, acceleration and braking",()=>{
 for(const modelId of ["crj-900","a320neo","a350-900","a380-800"]){
  const model=getAircraft(modelId),start={...source,standCode:"F"},end={...target,standCode:"F"};
  const plan=planTowRoute(data,modelId,start,end,origin);assert.ok(plan,modelId);
  let tow=beginGroundTow({status:"Planned",airportId:1,aircraftId:1,plan}),steps=0;
  assert.equal(tow.stage,"Pushback");
  while(tow.stage!=="Complete"&&steps++<1800){
   const before=tow.vehicle,next=stepLiveGround([before],origin).find(v=>v.id===1);
   assert.ok(next.s>=before.s-1e-6&&next.s<=before.path.length+1e-6,modelId);
   assert.ok(next.v<=before.v+before.path.kin.acceleration+1e-6,modelId);
   assert.ok(next.v>=Math.max(0,before.v-before.path.kin.deceleration)-1e-6,modelId);
   assert.ok(next.pose.groundSpeedKt<=(before.path.reverse?4:15)+1e-6,modelId);
   assert.ok([next.pose.lat,next.pose.lng,next.pose.heading].every(Number.isFinite));
   tow=advanceGroundTow(tow,next);
  }
  assert.equal(tow.stage,"Complete",modelId);
  assert.ok(distance(tow.vehicle.pose,end.position)*1852<.2,modelId);
  assert.equal(tow.vehicle.v,0,modelId);
  assert.ok(groundVehicleMarker({id:1,modelId,...tow.vehicle.pose,phase:"Disconnecting tug",groundTowActive:true}));
 }
});
test("route acceptance reports rejected candidates rather than calling a gate incompatible",()=>{
 const all=planTowRoutes(data,"a320neo",source,target,origin);
 assert.ok(all.length);
 const result=prepareGroundTow({...req,checkRoute:()=> "parked D-TEST at stand 103"});
 assert.equal(result.status,"Unavailable");assert.match(result.reason,/parked D-TEST at stand 103/);assert.match(result.reason,/candidate paths checked/);
 assert.equal(prepareGroundTow({...req,checkRoute:()=>null}).status,"Planned");
});

// No distance/time cutoff for live towing. This intentionally oversized
// synthetic apron is a regression for former 50km/45min/3600s limits.
test("long mapped tow is accepted without running an hour-long preflight",()=>{
 const at=Date.UTC(2026,11,11),airport={...origin,id:1,icao:"EDDM",ident:"EDDM",iata:"MUC",elevationFt:1487};
 const n={...data.graph.nodes},edges=[data.graph.edges[0]];let prev=1;
 for(let k=1;k<=12;k++){const id=100+k;n[id]=coords(p(j,90,k*5000));edges.push({from:prev,to:id,kind:"taxiway",lengthM:5000});prev=id;}
 const endPoint=p({lat:n[prev].lat,lng:n[prev].lon},0,80),end={...target,position:endPoint,accessPath:[endPoint,{lat:n[prev].lat,lng:n[prev].lon}],nodeId:prev,parkingVersion:2,remote:true,maxWingspanM:null};
 const start={...source,parkingVersion:2,remote:true,maxWingspanM:null},g={...data,graph:{nodes:n,edges}};
 const p2={...profile,homebase:airport,fleet:[{id:1,registration:"D-TEST",modelId:"a320neo",acquiredAt:at,location:airport}],routes:[],airlineIcao:"DLH"};
 const d={startedAt:at,cursor:at,tails:[{id:1,location:airport,readyAt:at,last:null}],flights:[],gateState:{occupied:[{aircraftId:1,airportId:1,stand:start}],reservations:[]}};
 const env={ground:{1:g},stands:{1:[start,end]}};
 const order=requestLegacyGroundTow(p2,d,env,{aircraftId:1,airportId:1,standId:end.id,confirmed:true});
 const plan=order.groundTows[1].plan;assert.ok(plan.distanceM>50000);
 const a=revalidateTowPlan(g,plan,airport),b=revalidateTowPlan(g,JSON.parse(JSON.stringify(plan)),airport);assert.ok(a);assert.equal(a,b);
 const changed=JSON.parse(JSON.stringify(plan));changed.paths[0].parts[0].p.cap+=1;
 assert.equal(revalidateTowPlan(g,changed,airport),null);
 assert.equal(revalidateTowPlan({...g,graph:{...g.graph,edges:[]}},plan,airport),null);
});
