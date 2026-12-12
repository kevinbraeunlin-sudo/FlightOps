import test from "node:test";
import assert from "node:assert/strict";
import {savedAssignments,assignmentSignature} from "../src/dispatchAssignments.js";
import {startDispatch,advanceDispatch,dispatchView,dispatchForecast,dispatchPreparationForecast,validateDispatch,positionOnFlight,departuresBetween,metersPerPixel,flightStatus} from "../src/dispatcher.js";
const time=Date.UTC(2026,11,7,6),min=60000;
const airport=(id,lng)=>({id,ident:"A"+id,name:"Airport "+id,icao:"",iata:"",lat:48,lng,zone:"UTC"});
const a=airport(1,10),b=airport(2,15);
const route=(id,origin,destination,departure,extra={})=>({id,origin,destination,flightNumber:String(id),departure,days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,...extra});
const fleet=[{id:1,modelId:"a318-100",location:a,acquiredAt:time,registration:"D-TEST"}];
const profile={airlineIcao:"DLH",fleet,routes:[route(1,a,b,"07:00"),route(2,b,a,"08:30",{returnOfId:1}),route(3,a,b,"07:15")]};
test("dispatch avoids duplicate assignment and honors turnarounds",()=>{const d=advanceDispatch(profile,startDispatch(profile,time),time+180*min);assert.equal(d.flights.length,3);assert.equal(d.flights[0].aircraftId,1);assert.equal(d.flights[1].aircraftId,null);assert.equal(d.flights[2].aircraftId,1);assert.equal(d.flights[2].departure,Date.UTC(2026,11,7,9));assert.equal(d.tails[0].location.id,a.id);assert.deepEqual(validateDispatch(d,fleet),d);});
test("checkpoint replay matches single pass and never rewinds",()=>{const start=startDispatch(profile,time),mid=advanceDispatch(profile,start,time+90*min),end=advanceDispatch(profile,mid,time+240*min);assert.deepEqual(end,advanceDispatch(profile,start,time+240*min));assert.equal(advanceDispatch(profile,end,time),end);});
test("clock and great-circle movement",()=>{const d=startDispatch(profile,time),v=dispatchView({...profile,dispatch:d},time+90*min);assert.equal(v.tails[0].status,"En route");assert.equal(v.markers.length,1);assert.ok(v.markers[0].lng>10&&v.markers[0].lng<15);assert.ok(v.markers[0].heading>70&&v.markers[0].heading<110);assert.equal(dispatchView({...profile,dispatch:d},time+135*min).tails[0].status,"Turnaround");assert.equal(metersPerPixel(0,2),metersPerPixel(0,1)/2);});
test("local weekdays, disabled flights and no past departures",()=>{assert.equal(departuresBetween([route(1,a,b,"07:00",{enabled:false})],time,time+86400000).length,0);assert.equal(departuresBetween([route(1,a,b,"07:00",{days:[1]})],time,time+86400000).length,0);assert.equal(departuresBetween(profile.routes,time+60*min,time+75*min).length,1);});

test("forecast is read-only and respects assigned tail location",()=>{const checkpoint=advanceDispatch(profile,startDispatch(profile,time),time+min);const snapshot=JSON.stringify(checkpoint);const forecast=dispatchForecast({...profile,dispatch:checkpoint},checkpoint,time+min);assert.equal(forecast[0].aircraftId,1);assert.equal(forecast[1].aircraftId,null);assert.equal(JSON.stringify(checkpoint),snapshot);});
test("minute checkpoint animates without falsely reporting catch-up",()=>{const p={...profile,dispatch:startDispatch(profile,time)},checkpoint=advanceDispatch(p,p.dispatch,time+90*min);const v=dispatchView(p,time+90*min+1000,checkpoint);assert.equal(v.catchingUp,false);assert.equal(v.at,time+90*min+1000);assert.equal(v.markers.length,1);});

const crjFleet=[{...fleet[0],modelId:"crj-200"}];
const crjRoute=(id,origin,destination,departure,extra={})=>route(id,origin,destination,departure,{modelIds:["crj-200"],...extra});
const lateProfile={airlineIcao:"DLH",fleet:crjFleet,routes:[crjRoute(1,a,b,"07:00"),crjRoute(2,b,a,"07:58",{returnOfId:1})]};
const pendingAt=time+118*min,readyAt=time+160*min,deadline=pendingAt+45*min;
test("late inbound waits, then assigns after actual arrival and full turnaround",()=>{const start=startDispatch(lateProfile,time),pending=advanceDispatch(lateProfile,start,pendingAt),f=pending.flights.find(f=>f.routeId===2);assert.equal(f.aircraftId,null);assert.equal(flightStatus(f,pendingAt),"Waiting for aircraft");assert.equal(pending.tails[0].last.routeId,1);assert.equal(dispatchView({...lateProfile,dispatch:pending},pendingAt,pending).tails[0].status,"En route");const recovered=advanceDispatch(lateProfile,pending,readyAt);const back=recovered.flights.find(f=>f.routeId===2);assert.equal(back.aircraftId,1);assert.equal(back.departure,readyAt);assert.equal(recovered.flights.length,2);assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(recovered)),crjFleet),recovered);});
test("late inbound recovery is identical for minute checkpoints and catch-up",()=>{const start=startDispatch(lateProfile,time);let d=start;for(let t=time;t<=deadline;t+=min)d=advanceDispatch(lateProfile,d,t);assert.deepEqual(d,advanceDispatch(lateProfile,start,deadline));});
test("arrival too late for full turnaround is cancelled without moving the tail",()=>{const p={...lateProfile,routes:[lateProfile.routes[0],crjRoute(2,b,a,"07:50")]};const d=advanceDispatch(p,startDispatch(p,time),deadline),f=d.flights.find(f=>f.routeId===2);assert.equal(f.aircraftId,null);assert.equal(flightStatus(f,deadline),"Cancelled");assert.equal(d.tails[0].location.id,b.id);assert.equal(d.tails[0].last.routeId,1);});
test("disabled or rescheduled pending departures cannot be revived",()=>{const pending=advanceDispatch(lateProfile,startDispatch(lateProfile,time),pendingAt);for(const edit of [{enabled:false},{departure:"12:00"},{destination:{...a,id:3}}]){const p={...lateProfile,routes:[lateProfile.routes[0],{...lateProfile.routes[1],...edit}]};const d=advanceDispatch(p,pending,deadline);assert.equal(d.flights.find(f=>f.routeId===2).aircraftId,null);assert.equal(d.flights.length,2);}});
test("two pending flights cannot reserve the same arriving aircraft",()=>{const p={...lateProfile,routes:[...lateProfile.routes,crjRoute(3,b,a,"07:59")]};const d=advanceDispatch(p,startDispatch(p,time),deadline);assert.equal(d.flights.find(f=>f.routeId===2).aircraftId,1);assert.equal(d.flights.find(f=>f.routeId===3).aircraftId,null);assert.equal(d.flights.filter(f=>f.aircraftId===1).length,2);});
test("forecast can expose the recovered pending flight without changing the saved checkpoint",()=>{const pending=advanceDispatch(lateProfile,startDispatch(lateProfile,time),pendingAt),snapshot=JSON.stringify(pending),f=dispatchForecast({...lateProfile,dispatch:pending},pending,pendingAt,2).find(f=>f.routeId===2);assert.equal(f.aircraftId,1);assert.equal(f.departure,readyAt);assert.equal(JSON.stringify(pending),snapshot);});

test("closed configured departure waits and retries when runway permission returns",()=>{
 const scheduled=time+60*min,rw=a=>({le:"09",he:"27",lePoint:{lat:a.lat,lng:a.lng},hePoint:{lat:a.lat,lng:a.lng+.05},lengthFt:12000,surface:"CON",closed:false});
 const config=departure=>[{airportId:1,stands:[],taxiRoutes:[],operatingConfigurations:[{flow:"09",runways:[{end:"09",departure,arrival:true}]}]}];
 const p={...profile,routes:[profile.routes[0]],airportPreferences:config(false)},env={wall:scheduled,runways:{1:[rw(a)],2:[rw(b)]},winds:{}};
 const pending=advanceDispatch(p,startDispatch(p,time),scheduled,env);
 assert.equal(pending.flights[0].aircraftId,null);
 assert.equal(flightStatus(pending.flights[0],scheduled),"Waiting for taxi");
 const recovered=advanceDispatch({...p,airportPreferences:config(true)},pending,scheduled+min,env);
 assert.equal(recovered.flights.length,1);assert.equal(recovered.flights[0].aircraftId,1);
 assert.equal(recovered.flights[0].runwayPlan.departure.ident,"09");
});

test("30 minute preparation forecasts the next tail without changing the saved rotation",()=>{
 const p={...profile,routes:[{...profile.routes[0],origin:{...a,iata:"MUC"},destination:{...b,iata:"STR"}},profile.routes[2]]};
 const stand={id:"way/1",label:"201A",remote:false,maxWingspanM:40,position:{lat:a.lat,lng:a.lng},heading:90};
 const start={...startDispatch(p,time),gateState:{occupied:[{airportId:1,aircraftId:1,stand}],reservations:[]}};
 const at=time+30*min,checkpoint=advanceDispatch(p,start,at),active={...p,dispatch:checkpoint},snapshot=JSON.stringify(checkpoint);
 assert.deepEqual(dispatchPreparationForecast(active,checkpoint,at-min),[]);
 const prepared=dispatchPreparationForecast(active,checkpoint,at);
 assert.equal(prepared.length,1);assert.equal(prepared[0].aircraftId,1);
 const view=dispatchView(active,at,checkpoint,prepared,"LH");
 assert.equal(view.tails[0].status,"Parked");
 assert.equal(view.markers[0].preparation.label,"30:00");
 assert.equal(view.markers[0].preparation.number,"LH1");assert.equal(view.markers[0].preparation.route,"MUC–STR");
 assert.equal(view.markers[0].preparation.provisional,true);
 assert.equal(dispatchView(active,at+1000,checkpoint,prepared).tails[0].preparation.label,"29:59");
 assert.equal(JSON.stringify(checkpoint),snapshot);
 const dispatched=advanceDispatch(p,checkpoint,time+60*min);
 assert.equal(dispatched.flights.length,1);assert.equal(dispatched.flights[0].aircraftId,1);
 assert.equal(dispatchView({...p,dispatch:dispatched},time+60*min,dispatched,prepared).tails[0].preparation,null);
});

test("turnaround suppresses departure countdown even after a short post-service gap",()=>{
 const last={routeId:1,number:"1",scheduled:time,departure:time,arrival:time+60*min,aircraftId:1,origin:a,destination:b,reason:""};
 const at=time+90*min,upcoming={routeId:2,number:"2",scheduled:at+30*min,departure:at+30*min,arrival:at+90*min,aircraftId:1,origin:b,destination:a,reason:""};
 const p={...profile,dispatch:{startedAt:time,cursor:at,tails:[{id:1,location:b,readyAt:at+25*min,last}],flights:[last]}};
 const during=dispatchView(p,at,p.dispatch,[upcoming]);
 assert.equal(during.tails[0].status,"Turnaround");assert.equal(during.tails[0].preparation,null);
 const after={...p.dispatch,cursor:at+26*min};
 assert.equal(dispatchView({...p,dispatch:after},at+26*min,after,[upcoming]).tails[0].preparation,null);
 const later={...upcoming,scheduled:at+90*min,departure:at+90*min,arrival:at+150*min};
 const idle={...after,cursor:at+60*min};
 const v=dispatchView({...p,dispatch:idle},at+60*min,idle,[later]);
 assert.equal(v.tails[0].preparation.label,"30:00");
});

test("recorded taxi failure retries within deadline but cannot be retroactively cleared by a later snapshot",()=>{
 const scheduled=time+60*min,rw=a=>({le:"09",he:"27",lePoint:{lat:a.lat,lng:a.lng},hePoint:{lat:a.lat,lng:a.lng+.05},lengthFt:12000,surface:"CON",closed:false});
 const config=departure=>[{airportId:1,stands:[],taxiRoutes:[],operatingConfigurations:[{flow:"09",runways:[{end:"09",departure,arrival:true}]}]}];
 const p={...profile,routes:[profile.routes[0],route(2,b,a,"10:30")],airportPreferences:config(false)};
 const env={wall:scheduled,runways:{1:[rw(a)],2:[rw(b)]},winds:{}};
 const pending=advanceDispatch(p,startDispatch(p,time),scheduled,env);
 assert.equal(pending.flights[0].aircraftId,null);
 const ready={...p,airportPreferences:config(true)};
 const late=advanceDispatch(ready,pending,scheduled+6*60*min,env);
 const first=advanceDispatch(ready,pending,scheduled+min,env);
 const incremental=advanceDispatch(ready,first,scheduled+6*60*min,env);
 assert.equal(late.flights[0].aircraftId,null);
 assert.equal(flightStatus(late.flights[0],scheduled+6*60*min),"Cancelled");
 assert.equal(incremental.flights[0].aircraftId,1);
 assert.equal(incremental.flights[0].departure,scheduled+min);
 assert.equal(incremental.flights[1].aircraftId,1);
 assert.equal(incremental.tails[0].location.id,a.id);
 const replay=advanceDispatch(ready,startDispatch(ready,time),scheduled+6*60*min,env);
 assert.equal(replay.flights[0].aircraftId,1);assert.equal(replay.flights[1].aircraftId,1);
 const blocked=advanceDispatch(p,pending,scheduled+6*60*min,env);
 assert.equal(blocked.flights[0].aircraftId,null);
 assert.equal(flightStatus(blocked.flights[0],scheduled+6*60*min),"Cancelled");
 assert.equal(blocked.tails[0].location.id,a.id);
});

test("two available tails operate overlapping departures, including same-minute departures, without double assignment",()=>{
 const c=airport(3,12),second={...fleet[0],id:2,registration:"D-TESB"};
 for(const departure of ["09:00","09:05"]){
  const p={...profile,fleet:[...fleet,second],routes:[route(1,a,b,"09:00"),route(2,a,c,departure),route(3,a,b,"09:10")]};
  const start=startDispatch(p,time),end=Date.UTC(2026,11,7,10),d=advanceDispatch(p,start,end);
  assert.equal(d.flights.find(f=>f.routeId===1).departure,Date.UTC(2026,11,7,9));
  assert.equal(d.flights.find(f=>f.routeId===2).departure,Date.UTC(2026,11,7,9,departure==="09:00"?0:5));
  assert.equal(new Set(d.flights.filter(f=>f.aircraftId!=null).map(f=>f.aircraftId)).size,2);
  assert.equal(d.flights.find(f=>f.routeId===3).aircraftId,null);
  assert.equal(flightStatus(d.flights.find(f=>f.routeId===3),end),"Cancelled");
  const mid=advanceDispatch(p,start,Date.UTC(2026,11,7,9,2));
  assert.deepEqual(advanceDispatch(p,mid,end),d);
  const single={...p,fleet};
  const only=advanceDispatch(single,startDispatch(single,time),end);
  assert.equal(only.flights.find(f=>f.routeId===2).aircraftId,null);
 }
});

test("saved future tail assignments survive reload and guide actual dispatch without changing history",()=>{
 const second={...fleet[0],id:2,registration:"D-TESB"},p={...profile,fleet:[...fleet,second],routes:[route(1,a,b,"07:00"),route(2,a,b,"07:00")]},env={persistAssignments:true};
 const start=advanceDispatch(p,startDispatch(p,time),time,env);
 assert.equal(start.flights.length,0);assert.equal(start.assignmentPlan.rows.length,2);
 const restored=validateDispatch(JSON.parse(JSON.stringify(start)),p.fleet);
 assert.deepEqual(restored,start);
 restored.assignmentPlan.rows[0].aircraftId=2;restored.assignmentPlan.rows[1].aircraftId=1;
 const forecast=dispatchForecast({...p,dispatch:restored},restored,time);
 assert.equal(forecast[0].aircraftId,2);assert.equal(forecast[1].aircraftId,1);
 const end=advanceDispatch(p,restored,time+60*min,env);
 assert.equal(end.flights[0].aircraftId,2);assert.equal(end.flights[1].aircraftId,1);
 assert.ok(end.assignmentPlan.rows.every(f=>f.scheduled>end.cursor));
});

test("operational edits invalidate persisted forecasts and departure prep without rewriting committed flights",()=>{
 const p={...profile,routes:[route(1,a,b,"07:00"),route(2,b,a,"10:00")]},env={persistAssignments:true};
 const start=advanceDispatch(p,startDispatch(p,time),time,env);
 assert.ok(savedAssignments({...p,dispatch:start},time).length);
 const frozen=JSON.stringify(start);
 const edits=[
  {...p,routes:[{...p.routes[0],rotationTurnaroundMinutes:80},p.routes[1]]},
  {...p,routes:[{...p.routes[0],timeBasis:"utc"},p.routes[1]]},
  {...p,routes:[{...p.routes[0],departureStandIds:["way/1"]},p.routes[1]]},
  {...p,airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],excluded:["way/1"]}]},
  {...p,groundProfiles:[{modelId:"a318-100",turnaround:80}]}
 ];
 for(const changed of edits){
  assert.notEqual(assignmentSignature(changed),start.assignmentPlan.signature);
  assert.deepEqual(savedAssignments({...changed,dispatch:start},time),[]);
 }
 const fares={...p,routes:[{...p.routes[0],fares:{economy:120}},p.routes[1]]};
 assert.equal(assignmentSignature(fares),assignmentSignature(p));
 assert.equal(JSON.stringify(start),frozen);
 const underway=advanceDispatch(p,start,time+70*min,env),old=JSON.stringify(underway.flights[0]);
 const changed={...p,routes:[p.routes[0],{...p.routes[1],departure:"11:00"}]};
 const refreshed=advanceDispatch(changed,underway,underway.cursor,env);
 assert.equal(JSON.stringify(refreshed.flights[0]),old);
 assert.equal(refreshed.assignmentPlan.signature,assignmentSignature(changed));
 assert.ok(refreshed.assignmentPlan.rows.every(f=>f.scheduled>refreshed.cursor));
});
test("stale saved forecasts cannot display a busy tail or a towing tail",()=>{
 const p={...profile,routes:[route(1,a,b,"07:00")]},d=advanceDispatch(p,startDispatch(p,time),time,{persistAssignments:true});
 assert.equal(savedAssignments({...p,dispatch:d},time).length,1);
 const busy={...d,tails:d.tails.map(t=>({...t,readyAt:time+90*min}))};
 assert.deepEqual(savedAssignments({...p,dispatch:busy},time),[]);
 assert.deepEqual(savedAssignments({...p,dispatch:{...d,groundTows:{1:{}}}},time),[]);
});
test("late minute checkpoint holds at the end of the last processed minute rather than jumping back to its cursor",()=>{
 const p={...profile,dispatch:startDispatch(profile,time)},cursor=time+90*min,checkpoint=advanceDispatch(p,p.dispatch,cursor);
 const before=dispatchView(p,cursor+min-1,checkpoint),during=dispatchView(p,cursor+min+200,checkpoint);
 assert.equal(before.at,cursor+min-1);assert.equal(during.at,before.at);assert.equal(during.catchingUp,true);
 assert.deepEqual(during.markers,before.markers);
 const next=advanceDispatch(p,checkpoint,cursor+min+250),after=dispatchView({...p,dispatch:next},cursor+min+250,next);
 assert.ok(after.at>during.at);assert.equal(after.catchingUp,false);
});

import {departureSlot} from "../src/departurePunctuality.js";
test("early off-block is bounded by the dated flight slot, readiness, and survives reload without duplicate departure",()=>{
 const scheduled=time+180*min,id=Array.from({length:200},(_,i)=>i+2).find(i=>departureSlot(i,scheduled)===scheduled-4*min);
 const p={...profile,routes:[route(1,a,b,"07:00"),route(id,b,a,"09:00",{returnOfId:1})]};
 // Inbound arrives 08:00, nominal A318 turnaround 60 min; a shorter
 // block allows actual turnaround to finish before the selected slot.
 p.routes[0]={...p.routes[0],blockMinutes:45};
 const start=startDispatch(p,time),before=advanceDispatch(p,start,scheduled-5*min);
 assert.equal(before.flights.length,1);
 const early=advanceDispatch(p,before,scheduled-4*min);
 const f=early.flights.find(x=>x.routeId===id);assert.ok(f);assert.equal(f.scheduled,scheduled);assert.equal(f.departure,scheduled-4*min);
 assert.equal(flightStatus(f,scheduled-4*min),"En route");
 const restored=validateDispatch(JSON.parse(JSON.stringify(early)),fleet);
 const after=advanceDispatch(p,restored,scheduled+min);
 assert.equal(after.flights.filter(x=>x.routeId===id).length,1);
 assert.deepEqual(after,advanceDispatch(p,start,scheduled+min));
 assert.ok(!dispatchForecast({...p,dispatch:restored},restored,early.cursor).some(x=>x.routeId===id&&x.scheduled===scheduled));
 const tight={...p,routes:[{...p.routes[0],blockMinutes:58},p.routes[1]]};
 const t=advanceDispatch(tight,startDispatch(tight,time),scheduled);
 assert.equal(t.flights.find(x=>x.routeId===id).departure,scheduled-2*min);
});

test("live runway reservation defers a simultaneous departure and retries without duplicate flights",()=>{
 const scheduled=time+60*min,finish=scheduled+10*min,c=airport(3,14),f=[fleet[0],{...fleet[0],id:2,registration:"D-ALT"}];
 const rw=x=>({le:"09",he:"27",lePoint:{lat:x.lat,lng:x.lng},hePoint:{lat:x.lat,lng:x.lng+.05},lengthFt:12000,surface:"CON",closed:false});
 const p={...profile,fleet:f,routes:[route(1,a,b,"07:00",{motionMode:"performance"}),route(2,a,c,"07:00",{motionMode:"performance"})]};
 const env={speedBasedDefault:true,runwayOccupancy:true,wall:time,runways:{1:[rw(a)],2:[rw(b)],3:[rw(c)]},winds:{}};
 const initial=startDispatch(p,time),first=advanceDispatch(p,initial,scheduled,env);
 assert.equal(first.flights.filter(x=>x.aircraftId!=null).length,1);
 assert.match(first.flights.find(x=>x.aircraftId==null).reason,/runway reserved/);
 const later=advanceDispatch(p,first,finish,env),assigned=later.flights.filter(x=>x.aircraftId!=null).sort((a,b)=>a.departure-b.departure);
 assert.equal(later.flights.length,2);assert.equal(assigned.length,2);
 assert.ok(assigned[1].departure>assigned[0].departure);assert.notEqual(assigned[0].aircraftId,assigned[1].aircraftId);
 assert.equal(assigned[0].arrival,first.flights.find(x=>x.aircraftId!=null).arrival);
 assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(later)),f),later);
});

test("flexible widebody departure preserves three A320neo tails for overlapping restricted flights",()=>{
 const models=["a320neo","a320neo","a320neo","747-8","787-9"];
 const p={...profile,fleet:models.map((modelId,i)=>({...fleet[0],id:i+1,modelId,registration:"D-TEST"+i})),routes:[
 route(1,a,b,"07:00",{modelIds:["a320neo","747-8","787-9"]}),
 ...[2,3,4].map((id,i)=>route(id,a,b,"07:"+String(5+i*5).padStart(2,"0"),{modelIds:["a320neo"]}))
 ]};
 const start=startDispatch(p,time),end=advanceDispatch(p,start,time+80*min);
 assert.ok([4,5].includes(end.flights.find(f=>f.routeId===1).aircraftId));
 assert.deepEqual(end.flights.filter(f=>f.routeId!==1).map(f=>f.aircraftId).sort(),[1,2,3]);
 assert.deepEqual(advanceDispatch(p,advanceDispatch(p,start,time+61*min),time+80*min),end);
});
test("per-type turnaround applies to the actual assigned aircraft, not the longest permitted type",()=>{
 const p={...profile,fleet:[{...fleet[0],modelId:"a320neo"}],routes:[route(1,a,b,"07:00",{modelIds:["a320neo","747-8"],rotationTurnaroundMinutes:150}),route(2,b,a,"09:00",{modelIds:["a320neo"]})]};
 const d=advanceDispatch(p,startDispatch(p,time),time+195*min);
 assert.equal(d.flights.find(f=>f.routeId===2).aircraftId,1);
 assert.equal(d.flights.find(f=>f.routeId===2).departure,time+180*min);
});
