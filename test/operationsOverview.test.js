import test from "node:test";import assert from "node:assert/strict";
import {dailyOperations,aircraftRotation,boardGate,boardingDeparture} from "../src/operationsOverview.js";
import {canStartDispatch,needsDispatchSync,startDispatch,advanceDispatch,dispatchView,dispatchForecast} from "../src/dispatcher.js";
const now=Date.UTC(2026,11,7,6),hour=3600000;
const a={id:1,ident:"A1",name:"Airport 1",icao:"",iata:"",lat:48,lng:10,zone:"Europe/Berlin"},b={...a,id:2,ident:"A2",name:"Airport 2",lng:15};
const route=(id,origin,destination,departure,extra={})=>({id,origin,destination,flightNumber:String(id),departure,days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,...extra});
const fleet=[{id:1,modelId:"a318-100",location:a,acquiredAt:now,registration:"D-TEST"}],p={airlineIcao:"DLH",homebase:a,fleet,routes:[route(1,a,b,"08:00"),route(2,b,a,"10:00"),route(3,a,b,"06:00")]};
test("automatic start requires owned aircraft, not a schedule",()=>{assert.equal(canStartDispatch(p),true);assert.equal(needsDispatchSync(p,now),true);assert.equal(needsDispatchSync({...p,fleet:[]},now),false);assert.equal(needsDispatchSync({...p,routes:[]},now),true);assert.equal(needsDispatchSync({...p,dispatch:startDispatch(p,now)},now),false);});
test("today combines forecasts and records without claiming past flights",()=>{const profile={...p,dispatch:startDispatch(p,now)},checkpoint=advanceDispatch(profile,profile.dispatch,now),view=dispatchView(profile,now,checkpoint),forecast=dispatchForecast(profile,checkpoint,now,26),d=dailyOperations(profile,view,forecast,now);assert.equal(d.rows.length,3);assert.equal(d.rows[0].status,"Not recorded");assert.equal(d.rows[1].source,"forecast");assert.equal(d.rows[1].aircraftId,1);assert.equal(d.counts.today,3);assert.equal(d.zone,"Europe/Berlin");});
test("rotation keeps actual and forecast separate",()=>{const profile={...p,dispatch:startDispatch(p,now)},checkpoint=advanceDispatch(profile,profile.dispatch,now+hour),view=dispatchView(profile,now+hour,checkpoint),forecast=dispatchForecast(profile,checkpoint,now+hour,26),rows=aircraftRotation(view,forecast,1,now+hour);assert.equal(rows[0].source,"record");assert.equal(rows[0].status,"En route");assert.equal(rows[1].source,"forecast");assert.equal(new Set(rows.map(f=>f.routeId+":"+f.scheduled)).size,rows.length);});

test("board displays the event's projected gate, never the aircraft's current parking stand",()=>{
 const initial={id:"way/1",label:"221"},returned={id:"way/2",label:"210A"},away={id:"way/3",label:"A18"};
 const first={source:"forecast",aircraftId:1,gates:{departure:initial,arrival:away,status:"released"}};
 const back={source:"forecast",aircraftId:1,gates:{departure:away,arrival:returned,status:"released"}};
 const later={source:"forecast",aircraftId:1,gates:{departure:returned,arrival:away,status:"reserved"}};
 assert.deepEqual(boardGate(first),{stand:initial,estimated:true,reserved:false});
 assert.equal(boardGate(back).stand,away);
 assert.equal(boardGate(back,true).stand,returned);
 assert.deepEqual(boardGate(later),{stand:returned,estimated:true,reserved:false});
 assert.equal(boardGate({...later,gates:null}).stand,null);
 assert.equal(boardGate({...later,source:"schedule"}).stand,null);
 assert.deepEqual(boardGate({...later,source:"record"},true),{stand:away,estimated:false,reserved:true});
 assert.deepEqual(boardGate({...later,source:"record"}),{stand:returned,estimated:false,reserved:false});
});

test("boarding follows only the matching active departure preparation and preserves disruptions",()=>{
 const departure=now+30*60000,flight={routeId:1,scheduled:departure,departure,aircraftId:1,source:"forecast",status:"Planned"};
 const prep={kind:"Departure prep",routeId:1,scheduled:departure,readyAt:departure};
 const view={active:true,at:now,tails:[{id:1,status:"Parked",preparation:prep}]};
 assert.equal(boardingDeparture(flight,view),true);
 assert.equal(boardingDeparture(flight,{...view,at:departure-1}),true);
 for(const at of [now-1,departure])assert.equal(boardingDeparture(flight,{...view,at}),false);
 for(const f of [{...flight,routeId:2},{...flight,scheduled:departure+hour},{...flight,aircraftId:2},{...flight,departure:departure+60000},{...flight,status:"Predicted delay"},{...flight,status:"No aircraft"},{...flight,source:"record"},{...flight,source:"schedule"},{...flight,gates:{status:"unavailable"}},{...flight,reason:"Taxi-out unavailable"}])assert.equal(boardingDeparture(f,view),false);
 for(const status of ["Turnaround","En route","Delayed"])assert.equal(boardingDeparture(flight,{...view,tails:[{...view.tails[0],status}]}),false);
 for(const v of [{...view,rewound:true},{...view,catchingUp:true},{...view,active:false},{...view,tails:[{...view.tails[0],preparation:null}]}])assert.equal(boardingDeparture(flight,v),false);
});
