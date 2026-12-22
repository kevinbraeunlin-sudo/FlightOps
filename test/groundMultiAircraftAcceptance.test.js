import test from 'node:test';
import assert from 'node:assert/strict';
import {offset} from '../src/runwayPlanning.js';
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers,liveRunwayIntrusion,liveShape,liveShapesConflict} from '../src/liveAircraftGround.js';
import {advanceLiveProgressiveDay} from '../src/progressiveLiveLab.js';
import {towerOwners} from '../src/progressiveTower.js';
import {flightStrip} from '../src/progressiveFlightStrip.js';
const origin={id:1,lat:48.69,lng:9.22},p=(x,y)=>offset(offset(origin,90,x/1852),0,y/1852);
const runway=(ref,y)=>({kind:'runway',ref,geometry:[p(-1800,y),p(1800,y)].map(q=>({lat:q.lat,lon:q.lng}))});
const data={features:[runway('09/27',0),runway('10/28',450)]},barriers=runwayBarriers(data,origin);
const route={id:1,origin,destination:{...p(50000,0),id:2}},ctx={data,profile:{homebase:origin,routes:[route]},environmentAt:at=>({wall:at,runways:{},winds:{}})};
function build(id,x,modelId){
 const points=[p(x,-200),p(x,200),p(x,450),p(x+100,450)],path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,barriers,origin,'10');
 assert.equal(limit.kind,'runway crossing required');
 const key=id+':0';
 return {key,tail:{id,modelId,airportId:1,phase:'Taxi-out',phaseAt:0,readyAt:0,flightKey:key},record:{aircraftId:id,routeId:1,scheduled:0,number:id,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:'Awaiting runway crossing',live:true,pose:livePose(path,limit.distance),motion:{s:limit.distance,end:limit.distance,kind:limit.kind,v:0,complete:true},taxi:{points,speedKt:22.5,runwayEnd:'10'}}}};
}
test('mixed aircraft compete for one physical crossing; only one grant at a time, both continue under Ground',()=>{
 const rows=[build(1,-500,'a320neo'),build(2,500,'787-9')],initial={version:1,cursor:1000,groundMode:'live-outbound',initialStands:{},queue:[],tails:rows.map(x=>x.tail),records:Object.fromEntries(rows.map(x=>[x.key,x.record]))};
 let state=initial,checkpoint=null,waited=false;
 for(let at=2000;at<=300000;at+=1000){
  state=advanceLiveProgressiveDay(state,at,ctx);
  const owners=towerOwners(state).filter(o=>o.key==='09/27');
  assert.ok(owners.length<=1,'physical runway shared without permission');
  const current=rows.map(x=>state.records[x.key]),g=current.map(r=>r.groundPreview);
  assert.ok(!liveShapesConflict([liveShape(g[0].pose,rows[0].tail.modelId,origin)],[liveShape(g[1].pose,rows[1].tail.modelId,origin)]),'aircraft envelopes overlap');
  for(let i=0;i<g.length;i++){
   const keys=liveRunwayIntrusion(g[i].pose,rows[i].tail.modelId,origin,barriers);
   assert.ok(keys.every(k=>owners.some(o=>o.id===rows[i].tail.id&&o.key===k)));
   if(g[i].stage==='Awaiting runway crossing'&&owners.some(o=>o.id!==rows[i].tail.id)){waited=true;assert.equal(flightStrip(current[i],rows[i].tail,at).controller,'Tower');assert.equal(g[i].motion.v,0);}
  }
  if(!checkpoint&&owners.length===1&&waited)checkpoint=JSON.parse(JSON.stringify(state));
  if(g.every(x=>x.stage==='Holding point'))break;
 }
 assert.ok(waited&&checkpoint);
 const [first,second]=rows.map(x=>state.records[x.key]);
 for(const r of [first,second]){
  assert.equal(r.groundPreview.stage,'Holding point');
  assert.equal(r.groundPreview.crossingHistory.length,1);
  assert.equal(r.actual.OFF,undefined);
  assert.ok(r.groundClearances.some(c=>c.kind==='taxiOut'&&c.grantedAt>=r.groundPreview.crossingHistory[0].clearedAt));
 }
 const grants=[first,second].map(r=>r.groundPreview.crossingHistory[0]).sort((a,b)=>a.grantedAt-b.grantedAt);
 assert.ok(grants[1].grantedAt>=grants[0].clearedAt);
 assert.deepEqual(advanceLiveProgressiveDay(checkpoint,state.cursor,ctx),state);
});
