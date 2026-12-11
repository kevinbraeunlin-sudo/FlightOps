import test from "node:test";
import assert from "node:assert/strict";
import {groundMovementBoard,groundTowCandidates} from "../src/groundMovementBoard.js";
const airport={id:1,icao:"EDDM",lat:48.35,lng:11.78},stand=(id,lat)=>({id:"way/"+id,label:String(id),position:{lat,lng:11.78},heading:0,standCode:"C",remote:true,parkingVersion:2,accessPath:[{lat,lng:11.78},{lat:lat-.001,lng:11.78}]});
const source=stand(1,48.35),target=stand(2,48.36),free=stand(10,48.37),other=stand(3,48.38);
const t={id:1,modelId:"a320neo",airportId:1,phase:"Parked",tasks:[],duties:[],nextIndex:0};
const scenario={profile:{fleet:[{id:1,modelId:"a320neo",registration:"D-TEST"},{id:2,modelId:"a320neo",registration:"D-BUSY"}],airportPreferences:[]},mappedAirports:[airport]};
const lifecycle={cursor:100000,tails:[t],initialStands:{1:source},records:{}};
test("board shows real distance progress across legs and history without changing runtime",()=>{
 const j={aircraftId:1,airportId:1,stage:"Holding",requestedAt:0,leg:1,s:75,pose:{groundSpeedKt:0},blocker:2,plan:{source,target,paths:[{length:25},{length:175}]}};
 const s={...lifecycle,tails:[{...t,phase:"Ground movement"}],groundTows:{1:j},groundTowHistory:[{aircraftId:2,airportId:1,from:"4",to:"5",requestedAt:0,completedAt:50000}]};
 const r={scenario,lifecycle:s},before=JSON.stringify(r),board=groundMovementBoard(r);
 assert.equal(board.active[0].progress,50);assert.equal(board.active[0].movedM,100);assert.equal(board.active[0].blocker,"D-BUSY");assert.equal(board.active[0].elapsedMs,100000);assert.equal(board.available.length,0);assert.equal(board.history[0].elapsedMs,50000);assert.equal(JSON.stringify(r),before);
 assert.deepEqual(groundMovementBoard(null).active,[]);
});
test("candidate prefilter respects current airport, duties, claims, geometry and capacity",()=>{
 const s={...lifecycle,records:{r:{aircraftId:2,destinationId:1,actual:{},arrivalStand:{status:"Reserved",stand:target}}}};
 const r={scenario,lifecycle:s},stands={1:[source,target,free,{...other,standCode:"B"},{...other,id:"way/4",parkingVersion:undefined}],2:[other]};
 assert.deepEqual(groundTowCandidates(r,1,stands).map(s=>s.id),[free.id]);
 assert.deepEqual(groundTowCandidates({...r,lifecycle:{...s,tails:[{...t,flightKey:"a"}]}},1,stands),[]);
 assert.deepEqual(groundTowCandidates(null,1,stands),[]);
});

test("A380 configured unknown capacity appears in candidates; E and unselected gates do not",()=>{
 const start={...source,standCode:"F"},approved={...free,standCode:undefined,maxWingspanM:null},wrong={...other,standCode:"E"},unknown={...target,standCode:undefined,maxWingspanM:null};
 const p={...scenario.profile,fleet:[{id:1,modelId:"a380-800",registration:"D-AIMA"}],airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],aircraftGateRules:[{modelId:"a380-800",standIds:[start.id,approved.id,wrong.id]}]}]};
 const r={scenario:{...scenario,profile:p},lifecycle:{...lifecycle,tails:[{...t,modelId:"a380-800"}],initialStands:{1:start}}};
 assert.deepEqual(groundTowCandidates(r,1,{1:[start,approved,wrong,unknown]}).map(s=>s.id),[approved.id]);
});
