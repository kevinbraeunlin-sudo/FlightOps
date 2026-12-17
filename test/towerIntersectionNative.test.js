import test from 'node:test';
import assert from 'node:assert/strict';
import {towerPlan,towerCanLineUp,towerTakeoffWait,towerOwners} from '../src/progressiveTower.js';
import {canReserveLanding} from '../src/progressiveLanding.js';
import {liveGroundPath,liveRunwayLimit,runwayBarriers} from '../src/liveAircraftGround.js';
import {offset} from '../src/runwayPlanning.js';
const o={id:43,lat:25.778,lng:-100.107,elevationFt:1274};
const p=(bearing,m,origin=o)=>offset(origin,bearing,m/1852);
const end=p(90,3000),center=p(90,900),north=p(0,1200,center),south=p(180,1200,center);
const entry=p(90,20),line=p(90,100),hold=p(180,200,entry);
const geometry=(a,b)=>[{lat:a.lat,lon:a.lng},{lat:b.lat,lon:b.lng}];
const data={features:[{kind:'runway',ref:'09/27',geometry:geometry(o,end)},{kind:'runway',ref:'18/36',geometry:geometry(north,south)}]};
const route={origin:o,destination:p(90,50000)};
const ctx={profile:{homebase:o},environmentAt:at=>({wall:at,runways:{43:[{le:'09',he:'27',lePoint:o,hePoint:end,lengthFt:9842,surface:'ASP'},{le:'18',he:'36',lePoint:north,hePoint:south,lengthFt:7874,surface:'ASP'}]},winds:{}})};
const path=liveGroundPath([hold,entry,line],'a320neo',22.5),barriers=runwayBarriers(data,o),limit=liveRunwayLimit(path,barriers,o,'09');
const g={taxi:{runwayEnd:'09'},motion:{s:limit.distance,v:0,complete:true,kind:limit.kind}},t={id:1,modelId:'a320neo'};
const build=()=>towerPlan(ctx,route,t,g,path,barriers,0);
const owner=(stage,plan)=>towerOwners({records:{a:{aircraftId:1,originId:43,groundPreview:{tower:{stage,plan,grantedAt:1000}}}}},43);
const foreign={id:2,key:'18/36',ident:'18',stage:'Go-around',shapes:[],fullShapes:[]};
test('Native Tower accepts mapped roll crossing, but waits if the second runway is owned',()=>{
 const plan=build();assert.ok(plan);assert.deepEqual(plan.crossedRunwayKeys,['18/36']);
 assert.equal(towerCanLineUp(plan,[],[],1,o),true);
 assert.equal(towerCanLineUp(plan,[foreign],[],1,o),false);
 assert.equal(towerTakeoffWait(plan,[foreign],[],1,o,1000,0),'Runway corridor occupied');
 assert.equal(towerTakeoffWait(plan,[],[],1,o,1000,0),null);
});
test('Native landing reservation sees the crossed physical runway only during active departure',()=>{
 const plan=build();assert.ok(plan);const landing={key:'18/36',shapes:[]};
 assert.equal(canReserveLanding(landing,2,owner('Line-up ready',plan)),true);
 for(const stage of ['Takeoff','Initial climb']){
  const active=owner(stage,JSON.parse(JSON.stringify(plan)));
  assert.deepEqual(active.map(x=>x.key),['09/27','18/36']);
  assert.equal(canReserveLanding(landing,2,active),false);
 }
 assert.equal(canReserveLanding(landing,2,owner('Handoff',plan)),true);
});
