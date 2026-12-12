import test from "node:test";import assert from "node:assert/strict";
import {purchaseAircraft,purchaseAircraftBatch,validateFleet,validateFleetBalance} from "../src/fleet.js";
import {parkDeliveredOrder,deliveryStandState,deliveryCandidates,deliveryDepartureReady} from "../src/deliveryParking.js";
import {allocateInitialStand,assignParkedStand} from "../src/gatePlanning.js";
import {getAircraft} from "../src/aircraft.js";
import {createState,transition} from "../src/clockCore.js";
import {makeExport,readExport,validateState} from "../src/storage.js";
import {validateDispatch,dispatchView} from "../src/dispatcher.js";
const t=Date.UTC(2026,11,4,12),homebase={id:1,ident:"AAAA",icao:"AAAA",iata:"",name:"Airport A",lat:48,lng:10,zone:"UTC",country:"DE",type:"large_airport"},p={homebase,fleet:[],routes:[],airlineIcao:"DLH",startingCapital:1,balance:1,unlimitedTestFunds:true};
const stand={id:"way/1",label:"G1",remote:false,maxWingspanM:80,parkingVersion:2,terminalNear:true,position:{lat:48,lng:10},heading:0,nodeId:1,accessPath:[{lat:48,lng:10},{lat:47.999,lng:10}]};
const action={modelId:"a319-100",registration:"D-TEST",liveryId:null};
test("delivery and initial allocation use final rollout heading for clearance",()=>{
 const model=getAircraft("a321neo"),first={...stand,heading:0,position:{lat:48,lng:10},accessPath:[{lat:48,lng:10},{lat:48.001,lng:10}]};
 const lng=10+40/(111320*Math.cos(48*Math.PI/180)),second={...stand,id:"way/2",label:"G2",heading:0,position:{lat:48,lng},accessPath:[{lat:48,lng},{lat:48,lng:lng+.001}]};
 const one=purchaseAircraft(p,{...action,modelId:model.id},t),parked=parkDeliveredOrder(p,one,t,[first.id],[first,second]);
 const order=purchaseAircraft(parked,{...action,modelId:model.id,registration:"D-NEW"},t),newTail=order.fleet.at(-1),gs=parked.dispatch.gateState;
 assert.equal(deliveryStandState(second,model,gs,1,true,order.fleet,[],order),"free");
 const oriented={...order,airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],standDepartures:[{featureId:second.id,mode:"rollout",directions:[]}]}]};
 assert.equal(deliveryStandState(second,model,gs,1,true,order.fleet,[],oriented),"blocked");
 assert.equal(allocateInitialStand(oriented,newTail,t,{1:[second]},gs.occupied),null);
 assert.throws(()=>parkDeliveredOrder(parked,oriented,t,[second.id],[first,second]),/blocked/);
 const staged={...parked.dispatch,tails:[...parked.dispatch.tails,{id:newTail.id,location:newTail.location,readyAt:t,last:null}]};
 assert.throws(()=>assignParkedStand(oriented,staged,t,1,newTail.id,second.id,[first,second]),/blocked/);
});
test("ordinary finite-budget purchase is atomic for occupied, reserved, incompatible and duplicate delivery slots",()=>{
 let s=createState(t);for(const a of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"normal"}])s=transition(s,a,t);
 s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},t);
 s=transition(s,{type:"selectDraftHomebase",homebase},t);s=transition(s,{type:"foundAirline"},t);
 const second={...stand,id:"way/2",label:"G2",position:{lat:48,lng:10.003},accessPath:[{lat:48,lng:10.003},{lat:47.999,lng:10.003}]},small={...second,id:"way/3",maxWingspanM:10},env={stands:{1:[stand,second,small]}};
 const buy={type:"purchaseAircraftBatch",modelId:"crj-200",registrations:["D-TEST","D-NEW"],liveryId:null,deliveryStandIds:[stand.id,second.id]};
 const before=JSON.stringify(s);
 for(const deliveryStandIds of [[stand.id,stand.id],[stand.id,small.id],[stand.id,"way/999"]]){assert.throws(()=>transition(s,{...buy,deliveryStandIds},t,env));assert.equal(JSON.stringify(s),before);}
 const n=validateState(transition(s,buy,t,env));assert.equal(n.airlineProfile.balance,38000000);assert.equal(n.airlineProfile.fleet.length,2);
 assert.deepEqual(n.airlineProfile.dispatch.gateState.occupied.map(o=>o.stand.id),buy.deliveryStandIds);
 const original=JSON.stringify(n);assert.throws(()=>transition(n,{...buy,registrations:["D-THIR","D-FOUR"]},t,env));assert.equal(JSON.stringify(n),original);
 const restored=readExport(JSON.parse(JSON.stringify(makeExport(n,t))),t,n.revision);
 assert.deepEqual(restored.airlineProfile.fleet,n.airlineProfile.fleet);assert.deepEqual(restored.airlineProfile.dispatch.gateState,n.airlineProfile.dispatch.gateState);
 assert.equal(restored.airlineProfile.balance,n.airlineProfile.balance);
 assert.equal(deliveryStandState(second,getAircraft("crj-200"),{occupied:[],reservations:[{airportId:1,stand:second}]},1,true,n.airlineProfile.fleet),"reserved");
});
test("test-funded purchases preserve normal balance after switch off",()=>{const n=purchaseAircraft(p,action,t);assert.equal(n.balance,1);assert.equal(n.fleet[0].testFunded,true);const saved=validateFleet(n.fleet,"DLH");assert.equal(validateFleetBalance(1,1,saved),1);assert.throws(()=>purchaseAircraft({...n,unlimitedTestFunds:false},{...action,registration:"D-NEW"},t),/Insufficient/);});
test("delivery places aircraft on exact chosen stand and preserves exclusive occupancy",()=>{const n=purchaseAircraft(p,action,t),parked=parkDeliveredOrder(p,n,t,[stand.id],[stand]);assert.equal(parked.dispatch.gateState.occupied[0].stand.id,stand.id);assert.equal(dispatchView(parked,t,parked.dispatch).markers[0].standLabel,"G1");assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(parked.dispatch)),parked.fleet),parked.dispatch);const n2=purchaseAircraft(parked,{...action,registration:"D-NEW"},t);assert.throws(()=>parkDeliveredOrder(parked,n2,t,[stand.id],[stand]),/occupied/);assert.throws(()=>parkDeliveredOrder(p,n,t,[],[stand]),/different delivery stand/);});

test("test mode permits unknown stand size for widebodies but not known too-small stands",()=>{const model={icao:"A388",wingspanM:79.75};const unknown={...stand,maxWingspanM:null};assert.equal(deliveryStandState(unknown,model,null,1),"incompatible");assert.equal(deliveryStandState(unknown,model,null,1,true),"free");assert.equal(deliveryStandState({...stand,maxWingspanM:40},model,null,1,true),"incompatible");assert.equal(deliveryStandState({...unknown,position:null},model,null,1,true),"unverified");});

test("automatic delivery ranks known compatible free stands and excludes selected or occupied positions",()=>{
 const model={icao:"A333",wingspanM:60.3},unknown={...stand,id:"way/2",label:"G2",maxWingspanM:null,position:{lat:48,lng:10.002},accessPath:[{lat:48,lng:10.002},{lat:47.999,lng:10.002}]},small={...stand,id:"way/3",label:"G3",maxWingspanM:35},occupied={...stand,id:"way/4",label:"G4"};
 const profile={...p,dispatch:{gateState:{occupied:[{airportId:1,stand:occupied}],reservations:[]}}};
 assert.deepEqual(deliveryCandidates(profile,model,[unknown,small,occupied,stand]).map(s=>s.id),[stand.id,unknown.id]);
 assert.deepEqual(deliveryCandidates(profile,model,[unknown,stand],[stand.id]).map(s=>s.id),[unknown.id]);
 assert.equal(deliveryDepartureReady(null,p,"a319-100",stand,[]),false);
});

test("batch delivery assigns every aircraft its own stand atomically",()=>{
 const regs=["D-AAAA","D-AAAB","D-AAAC"],order=purchaseAircraftBatch(p,{...action,registrations:regs},t);
 const stands=[stand,...[2,3].map(i=>({...stand,id:"way/"+i,label:"G"+i,position:{lat:48,lng:10+i*.001},accessPath:[{lat:48,lng:10+i*.001},{lat:47.999,lng:10+i*.001}]}))];
 const ids=stands.map(s=>s.id),delivered=parkDeliveredOrder(p,order,t,ids,stands);
 assert.deepEqual(delivered.fleet.map(a=>a.registration),regs);
 assert.deepEqual(delivered.dispatch.gateState.occupied.map(o=>o.stand.id),ids);
 assert.equal(p.fleet.length,0);
 assert.throws(()=>parkDeliveredOrder(p,order,t,[ids[0],ids[0],ids[2]],stands),/different delivery stand/);
 assert.throws(()=>parkDeliveredOrder(p,order,t,[ids[0],ids[1]],stands),/different delivery stand/);
 assert.throws(()=>parkDeliveredOrder(p,order,t,[ids[0],ids[1],"way/99"],stands),/unavailable/);
});

test("adjacent overlapping delivery positions are rejected before committing the batch",()=>{
 const regs=["D-AAAA","D-AAAB"],order=purchaseAircraftBatch(p,{...action,registrations:regs},t);
 const close={...stand,id:"way/2",label:"202B",position:{lat:48,lng:10.00015},accessPath:[{lat:48,lng:10.00015},{lat:47.999,lng:10.00015}]};
 const model={wingspanM:34.1,lengthM:33.84};
 assert.equal(deliveryStandState(close,model,null,1,true,[],[stand]),"blocked");
 assert.equal(deliveryCandidates(p,model,[stand,close],[stand.id]).length,0);
 assert.throws(()=>parkDeliveredOrder(p,order,t,[stand.id,close.id],[stand,close]),/blocked by adjacent/);
 assert.equal(p.fleet.length,0);
});
