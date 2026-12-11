import test from "node:test";
import assert from "node:assert/strict";
import {normalizeInfrastructure} from "../src/airportInfrastructure.js";
import {normalizeGseInfrastructure,reviewedGseRoute,gseCoverage} from "../src/gseInfrastructure.js";
import {planGseApproach} from "../src/gseApproach.js";
import {livePose,liveShape,liveShapesConflict,stepLiveGround} from "../src/liveAircraftGround.js";
const a={id:1,lat:48.35,lng:11.78,type:"large_airport"},p=(lat,lon)=>({lat,lon}),start=p(a.lat,a.lng),mid=p(a.lat,a.lng+.002),end=p(a.lat,a.lng+.004),way=(id,nodes,geometry,tags={})=>({type:"way",id,nodes,geometry,tags:{highway:"service",...tags}});
const raw=[way(1,[1,2],[start,mid],{oneway:"yes"}),way(2,[2,3],[mid,end]),way(3,[4,5],[mid,end]),way(4,[3,6],[end,p(a.lat+.001,a.lng+.004)],{motor_vehicle:"no"}),{type:"node",id:1,...start,tags:{parking:"ground_support_equipment"}}];
const req={fromNodeId:1,toNodeId:3,approvedWayIds:["way/1","way/2"]};
test("GSE candidates do not alter aircraft graph or old cache data; shared IDs only",()=>{
 const base={elements:[]},old=normalizeInfrastructure(base,a,0),d=normalizeInfrastructure({...base,gseElements:raw},a,0);
 assert.deepEqual(d.graph,old.graph);assert.deepEqual(d.features,old.features);assert.equal(old.gse,undefined);
 assert.deepEqual(gseCoverage(d),{status:"review required",roads:3,parking:1,connectedParking:1});
 assert.deepEqual(reviewedGseRoute(d.gse,req).nodes,[1,2,3]);
 for(const r of [{...req,approvedWayIds:[]},{...req,approvedWayIds:["way/1"]},{...req,fromNodeId:3,toNodeId:1},{...req,toNodeId:5},{...req,toNodeId:6}])assert.equal(reviewedGseRoute(d.gse,r),null);
 assert.equal(gseCoverage(old).status,"not extracted");
});
test("approved GSE preview rejects runway crossing and uses same shared stopping envelope",()=>{
 const runway=(x,y)=>({kind:"runway",ref:"08/26",geometry:[x,y]});
 const gse=normalizeGseInfrastructure(raw),data={gse,features:[runway(p(a.lat-.02,a.lng),p(a.lat-.02,a.lng+.03))]};
 const plan=planGseApproach(data,a,"schopf_f59",req);assert.ok(plan);
 assert.equal(planGseApproach({...data,features:[]},a,"schopf_f59",req),null);
 assert.equal(planGseApproach({...data,features:[runway(p(a.lat-.01,a.lng+.002),p(a.lat+.01,a.lng+.002))]},a,"schopf_f59",req),null);
 let v={id:-1,modelId:plan.path.modelId,path:plan.path,s:0,v:0,end:plan.path.length,pose:plan.start};
 const obstacle={id:1,modelId:"a320neo",pose:livePose(plan.path,130)};
 let stopped=false;
 for(let i=0;i<200;i++){
  v=stepLiveGround([v,obstacle],a).find(x=>x.id===-1);
  assert.ok(!liveShapesConflict([liveShape(v.pose,v.modelId,a)],[liveShape(obstacle.pose,obstacle.modelId,a)]));
  assert.ok(v.pose.groundSpeedKt<=12+1e-6);
  if(v.blocker===1&&v.v<.01){stopped=true;break;}
 }
 assert.ok(stopped);assert.ok(v.s<130);
 for(let i=0;i<300&&!v.complete;i++)v=stepLiveGround([v],a)[0];
 assert.ok(v.complete);assert.equal(v.v,0);assert.equal(v.s,v.end);
});
