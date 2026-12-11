import test from "node:test";
import assert from "node:assert/strict";
import {offset,distance} from "../src/runwayPlanning.js";
import {planTowRoute,prepareGroundTow,beginGroundTow,advanceGroundTow} from "../src/groundTow.js";
import {livePose,liveShape,liveShapesConflict,stepLiveGround} from "../src/liveAircraftGround.js";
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
