import test from "node:test";import assert from "node:assert/strict";
import {purchaseAircraft,purchaseAircraftBatch,validateFleet,validateFleetBalance} from "../src/fleet.js";
import {parkDeliveredOrder,deliveryStandState,deliveryCandidates,deliveryDepartureReady} from "../src/deliveryParking.js";
import {validateDispatch,dispatchView} from "../src/dispatcher.js";
const t=Date.UTC(2026,11,4,12),homebase={id:1,ident:"AAAA",icao:"AAAA",iata:"",name:"Airport A",lat:48,lng:10,zone:"UTC",country:"DE",type:"large_airport"},p={homebase,fleet:[],routes:[],airlineIcao:"DLH",startingCapital:1,balance:1,unlimitedTestFunds:true};
const stand={id:"way/1",label:"G1",remote:false,maxWingspanM:80,parkingVersion:2,terminalNear:true,position:{lat:48,lng:10},heading:0,nodeId:1,accessPath:[{lat:48,lng:10},{lat:47.999,lng:10}]};
const action={modelId:"a319-100",registration:"D-TEST",liveryId:null};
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
