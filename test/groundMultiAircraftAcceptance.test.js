import test from 'node:test';
import assert from 'node:assert/strict';
import {offset} from '../src/runwayPlanning.js';
import {liveGroundPath,livePose,liveRunwayLimit,runwayBarriers,liveRunwayIntrusion,liveShape,liveShapesConflict} from '../src/liveAircraftGround.js';
import {advanceLiveProgressiveDay,createLiveTailLookup} from '../src/progressiveLiveLab.js';
import {towerOwners} from '../src/progressiveTower.js';
import {flightStrip} from '../src/progressiveFlightStrip.js';
const origin={id:1,lat:48.69,lng:9.22},p=(x,y)=>offset(offset(origin,90,x/1852),0,y/1852);
const runway=(ref,y)=>({kind:'runway',ref,geometry:[p(-1800,y),p(1800,y)].map(q=>({lat:q.lat,lon:q.lng}))});
const data={features:[runway('09/27',0),runway('10/28',450)]},barriers=runwayBarriers(data,origin);
const route={id:1,origin,destination:{...p(50000,0),id:2}},ctx={data,profile:{homebase:origin,routes:[route]},environmentAt:at=>({wall:at,runways:{},winds:{}})};
function build(id,x,modelId,startY=-200){
 const points=[p(x,startY),p(x,200),p(x,450),p(x+100,450)],path=liveGroundPath(points,modelId,22.5),limit=liveRunwayLimit(path,barriers,origin,'10');
 assert.equal(limit.kind,'runway crossing required');
 const key=id+':0';
 return {key,tail:{id,modelId,airportId:1,phase:'Taxi-out',phaseAt:0,readyAt:0,flightKey:key},record:{aircraftId:id,routeId:1,scheduled:0,number:id,originId:1,destinationId:2,actual:{OUT:0},groundPreview:{stage:'Awaiting runway crossing',live:true,pose:livePose(path,limit.distance),motion:{s:limit.distance,end:limit.distance,kind:limit.kind,v:0,complete:true},taxi:{points,speedKt:22.5,runwayEnd:'10'}}}};
}
test('mixed aircraft at separate taxiways share the same runway with individual grants, then return to Ground',()=>{
 const rows=[build(1,-500,'a320neo'),build(2,500,'787-9')],initial={version:1,cursor:1000,groundMode:'live-outbound',initialStands:{},queue:[],tails:rows.map(x=>x.tail),records:Object.fromEntries(rows.map(x=>[x.key,x.record]))};
 let state=initial,checkpoint=null,concurrent=false;
 for(let at=2000;at<=300000;at+=1000){
  state=advanceLiveProgressiveDay(state,at,ctx);
  const owners=towerOwners(state).filter(o=>o.key==='09/27');
  assert.ok(owners.length<=2);concurrent ||= owners.length===2;
  const current=rows.map(x=>state.records[x.key]),g=current.map(r=>r.groundPreview);
  assert.ok(!liveShapesConflict([liveShape(g[0].pose,rows[0].tail.modelId,origin)],[liveShape(g[1].pose,rows[1].tail.modelId,origin)]),'aircraft envelopes overlap');
  for(let i=0;i<g.length;i++){
   const keys=liveRunwayIntrusion(g[i].pose,rows[i].tail.modelId,origin,barriers);
   assert.ok(keys.every(k=>owners.some(o=>o.id===rows[i].tail.id&&o.key===k)));
   if(g[i].crossing)assert.equal(flightStrip(current[i],rows[i].tail,at).controller,'Tower');
  }
  if(!checkpoint&&owners.length===2)checkpoint=JSON.parse(JSON.stringify(state));
  if(g.every(x=>x.stage==='Holding point'))break;
 }
 assert.ok(concurrent&&checkpoint);
 const [first,second]=rows.map(x=>state.records[x.key]);
 for(const r of [first,second]){
  assert.equal(r.groundPreview.stage,'Holding point');
  assert.equal(r.groundPreview.crossingHistory.length,1);
  assert.equal(r.actual.OFF,undefined);
  assert.ok(r.groundClearances.some(c=>c.kind==='taxiOut'&&c.grantedAt>=r.groundPreview.crossingHistory[0].clearedAt));
 }
 const grants=[first,second].map(r=>r.groundPreview.crossingHistory[0]).sort((a,b)=>a.grantedAt-b.grantedAt);
 assert.ok(grants[1].grantedAt<grants[0].clearedAt,'independent crossings should overlap in time');
 assert.deepEqual(advanceLiveProgressiveDay(checkpoint,state.cursor,ctx),state);
});

// Same taxiway: the rear aircraft must follow the physically leading one,
 // regardless of tail ID. The original ground controller remains responsible.
test('same taxiway follower yields to physical leader and receives its own later crossing',()=>{
 const lead=build(9,0,'a320neo'),rear=build(1,0,'a320neo',-500);
 const g=rear.record.groundPreview,path=liveGroundPath(g.taxi.points,rear.tail.modelId,22.5);
 g.stage='Taxi-out';g.pose=livePose(path,0);g.motion={...g.motion,s:0,v:0,complete:false};
 const rows=[rear,lead],initial={version:1,cursor:1000,groundMode:'live-outbound',initialStands:{},queue:[],tails:rows.map(x=>x.tail),records:Object.fromEntries(rows.map(x=>[x.key,x.record]))};
 let state=initial,checkpoint=null;
 for(let at=2000;at<=300000;at+=1000){
  state=advanceLiveProgressiveDay(state,at,ctx);
  const a=state.records[lead.key].groundPreview,b=state.records[rear.key].groundPreview,owners=towerOwners(state).filter(o=>o.key==='09/27');
  assert.ok(owners.length<=1);
  assert.ok(a.pose.lat>=b.pose.lat,'follower overtook physical leader');
  assert.ok(!liveShapesConflict([liveShape(a.pose,lead.tail.modelId,origin)],[liveShape(b.pose,rear.tail.modelId,origin)]));
  for(const [row,g] of [[lead,a],[rear,b]])assert.ok(liveRunwayIntrusion(g.pose,row.tail.modelId,origin,barriers).every(k=>owners.some(o=>o.id===row.tail.id&&o.key===k)));
  if(!checkpoint&&owners.some(o=>o.id===lead.tail.id))checkpoint=JSON.parse(JSON.stringify(state));
  if(a.crossingHistory?.length===1&&b.crossingHistory?.length===1)break;
 }
 const a=state.records[lead.key].groundPreview.crossingHistory?.[0],b=state.records[rear.key].groundPreview.crossingHistory?.[0];
 assert.ok(a&&b&&checkpoint);
 assert.ok(b.grantedAt>=a.clearedAt);
 assert.deepEqual(advanceLiveProgressiveDay(checkpoint,state.cursor,ctx),state);
});

test('checkpoint-local aircraft lookup follows state replacement, additions, reorders and retirement',()=>{
 const lookup=createLiveTailLookup(),a={id:1,phase:'Taxi-out'},b={id:2,phase:'Parked'},tails=[a,b];
 assert.equal(lookup(tails,1),a);
 assert.equal(lookup(tails,2),b);
 assert.equal(lookup(tails,3),undefined);
 const cloned=JSON.parse(JSON.stringify(tails));
 cloned[0].phase='Takeoff';
 assert.equal(lookup(cloned,1),cloned[0]);
 assert.notEqual(lookup(cloned,1),a);
 cloned.push({id:3,phase:'Parked'});
 assert.equal(lookup(cloned,3),cloned[2]);
 cloned.reverse();
 assert.equal(lookup(cloned,1),cloned[2]);
 cloned[2]={id:4,phase:'Parked'};
 assert.equal(lookup(cloned,1),undefined);
 assert.equal(lookup(cloned,4),cloned[2]);
 const remaining=cloned.filter(t=>t.id!==2);
 assert.equal(lookup(remaining,2),undefined);
 assert.equal(lookup(remaining,3),remaining[0]);
 assert.deepEqual(remaining.map(t=>t.id),[3,4]);
});

test('catch-up batch preserves crossing grants and exact checkpoint replay with historical records',()=>{
 const rows=[build(1,-500,'a320neo'),build(2,500,'787-9')];
 const history=Object.fromEntries(Array.from({length:500},(_,i)=>['historical:'+i,{aircraftId:100+i,routeId:1,scheduled:0,originId:1,destinationId:2,actual:{OUT:0,OFF:0,ON:0,IN:0},groundPreview:{stage:'On-block'}}]));
 const initial={version:1,cursor:1000,groundMode:'live-outbound',initialStands:{},queue:[],tails:rows.map(x=>x.tail),records:{...history,...Object.fromEntries(rows.map(x=>[x.key,x.record]))}};
 const target=61000,start=performance.now(),batch=advanceLiveProgressiveDay(initial,target,ctx),elapsed=performance.now()-start;
 let step=initial;for(let at=2000;at<=target;at+=1000)step=advanceLiveProgressiveDay(step,at,ctx);
 assert.deepEqual(batch,step);
 assert.deepEqual(Object.fromEntries(Object.keys(history).map(k=>[k,batch.records[k]])),history);
 assert.ok(rows.every(x=>batch.records[x.key].groundPreview.crossing?.grantedAt!=null||batch.records[x.key].groundPreview.crossingHistory?.length));
 console.log('CATCHUP_CROSSING_BATCH '+JSON.stringify({simulatedSeconds:60,historicalRecords:500,elapsedMs:Math.round(elapsed),replay:true}));
});
