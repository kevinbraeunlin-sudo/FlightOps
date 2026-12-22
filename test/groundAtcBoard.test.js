import test from 'node:test';
import assert from 'node:assert/strict';
import {groundAtcBoard} from '../src/groundAtcBoard.js';
const at=10000,scenario={mappedAirports:[{id:42,icao:'MMMX'},{id:43,icao:'MMMY'}],profile:{airlineIcao:'AMX',fleet:[]}};
const r=(id,extra={})=>({aircraftId:id,number:id,routeId:id,scheduled:1000,originId:42,destinationId:43,actual:{},...extra});
const tail=(id,airportId=42)=>({id,airportId,flightKey:id+':1000',modelId:'787-9',phase:'Taxi-out'});
test('ground board only shows current ground duties, retains controller contact across crossings',()=>{
 const records={'1:1000':r(1),'2:1000':r(2,{actual:{OUT:2000},groundPreview:{stage:'Taxi-out',crossingContact:{controller:'Tower',next:{key:'05R/23L'}},crossingHistory:[{runway:'05L/23R',grantedAt:3000,clearedAt:4000}]}}),'3:1000':r(3,{actual:{OUT:2000,OFF:3000},groundPreview:{stage:'Initial climb'}}),'4:1000':r(4,{actual:{OUT:2000,OFF:3000,ON:6000},groundPreview:{stage:'Taxi-in',taxiIn:{},landing:{stage:'Vacated'}}}),'5:1000':r(5,{actual:{IN:9000}}),'6:1000':r(6)};
 const state={cursor:at,records,tails:[tail(1),tail(2),tail(3,null),tail(4,43),tail(5)],initialStands:{}},before=JSON.stringify(state);
 const b=groundAtcBoard(state,scenario);
 assert.deepEqual(b.rows.map(x=>[x.aircraftId,x.controller]),[[1,'Delivery'],[2,'Tower'],[4,'Ground']]);
 assert.equal(b.rows[1].nextCrossing,'05R/23L');assert.equal(b.owners.length,0);
 assert.equal(b.rows[1].clearances.filter(x=>x.type==='clearance').length,1);
 assert.deepEqual(b.airports.map(a=>a.code),['MMMX','MMMY']);assert.equal(JSON.stringify(state),before);
 assert.deepEqual(groundAtcBoard(JSON.parse(before),scenario),b);
});
