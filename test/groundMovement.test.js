import test from "node:test";
import assert from "node:assert/strict";
import {buildGroundPlan,groundDeparturePosition,planGroundDeparture,validateGroundDeparture} from "../src/groundMovement.js";
import {startDispatch,advanceDispatch,validateDispatch,positionOnFlight} from "../src/dispatcher.js";
import {distance} from "../src/runwayPlanning.js";
const p=(lat,lng)=>({lat,lng}),points=[p(48.001,10),p(48.001,10.003),p(48,10.003)],entry=points.at(-1),opposite=p(48,10.043);
const rw={ident:"09",threshold:entry,opposite,heading:90,lengthFt:10000};
const stand={id:"node/1",label:"G1",remote:false,maxWingspanM:40};
const data={features:[{id:"node/1",kind:"parking_position"},{id:"way/1",kind:"runway",ref:"09/27",nodeIds:[3,4]},{id:"way/2",kind:"taxiway",nodeIds:[1,2,3]}],graph:{nodes:{1:{lat:48.001,lon:10},2:{lat:48.001,lon:10.003},3:{lat:48,lon:10.003},4:{lat:48,lon:10.043}},edges:[{from:1,to:2,kind:"taxiway",wayId:"way/2",lengthM:223},{from:2,to:3,kind:"taxiway",wayId:"way/2",lengthM:111},{from:3,to:4,kind:"runway",wayId:"way/1",lengthM:2980}],positions:[{featureId:stand.id,connectedNodeIds:[1]}]}};
test("ground movement starts and ends at zero with continuous speed and turn limit",()=>{const plan=buildGroundPlan(points,22.5);assert.equal(plan.segments[0].v0,0);assert.equal(plan.segments.at(-1).v1,0);for(let i=1;i<plan.segments.length;i++)assert.ok(Math.abs(plan.segments[i].v0-plan.segments[i-1].v1)<1e-8);assert.ok(plan.segments.every(s=>s.v0<=22.5*.514444+1e-8&&s.v1<=22.5*.514444+1e-8));assert.ok(plan.durationMs>40000);assert.ok(plan.segments.some(s=>s.phase==="Pushback"));assert.ok(plan.segments.some(s=>s.phase==="Taxi-out"));});
test("mapped stand to matched runway entry; disconnected stand rejected",()=>{const x=planGroundDeparture(data,{},1,"a318-100",stand,rw);assert.ok(x);assert.deepEqual(x.ground.points.slice(0,-1),points);assert.equal(x.ground.version,3);assert.equal(x.ground.modelId,"a318-100");assert.ok(distance(x.ground.points.at(-1),x.runway.threshold)<1e-7);assert.equal(planGroundDeparture(data,{},1,"a318-100",{...stand,id:"node/99"},rw),null);});
test("dispatcher adds taxi duration, freezes path and validates restored flight",()=>{const time=Date.UTC(2026,11,7,6),origin={id:1,ident:"AAAA",name:"Airport A",icao:"AAAA",iata:"",lat:48,lng:10,zone:"UTC",elevationFt:300},destination={...origin,id:2,ident:"BBBB",icao:"BBBB",lng:12};const fleet=[{id:1,modelId:"a318-100",location:origin,acquiredAt:time,registration:"D-TEST"}],profile={airlineIcao:"DLH",homebase:origin,fleet,routes:[{id:1,origin,destination,flightNumber:"1",departure:"07:00",days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,motionMode:"performance"}]};const env={speedBasedDefault:true,stands:{1:[stand]},ground:{1:data},runways:{1:[{le:"09",he:"27",lePoint:entry,hePoint:opposite,lengthFt:10000,surface:"ASP"}]},winds:{},wall:time};const d=advanceDispatch(profile,startDispatch(profile,time),time+3600000,env);const flight=d.flights[0];assert.ok(flight.groundDeparture);assert.equal(flight.gates.departure.id,stand.id);assert.equal(positionOnFlight(flight,flight.departure).phase,"Pushback");const end=flight.departure+flight.groundDeparture.durationMs;assert.equal(positionOnFlight(flight,end).phase,"Takeoff");assert.ok(distance(groundDeparturePosition(flight,end),positionOnFlight(flight,end))<1e-5);assert.ok(Math.abs(groundDeparturePosition(flight,end).heading-positionOnFlight(flight,end).heading)<.1);assert.equal(flight.taxiOutObservation,undefined);const predicted=advanceDispatch(profile,d,end,env,true);assert.equal(predicted.flights[0].taxiOutObservation,undefined);const before=advanceDispatch(profile,d,end-1,env);assert.equal(before.flights[0].taxiOutObservation,undefined);const after=advanceDispatch(profile,before,end+1000,env);assert.equal(after.flights[0].taxiOutObservation.actualMs,flight.groundDeparture.durationMs);assert.equal(after.flights[0].taxiOutObservation.takeoffAt,end);assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(after)),fleet),after);assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(d)),fleet),d);});

test("mapped parked tail stays on stand if no permitted connected departure path exists",()=>{const time=Date.UTC(2026,11,7,6),origin={id:1,ident:"EDDF",name:"Frankfurt",icao:"EDDF",iata:"FRA",lat:48,lng:10,zone:"UTC"},destination={...origin,id:2,ident:"BBBB",icao:"BBBB",iata:"",lng:12};const fleet=[{id:1,modelId:"a318-100",location:origin,acquiredAt:time,registration:"D-TEST"}],profile={airlineIcao:"DLH",homebase:origin,fleet,routes:[{id:1,origin,destination,flightNumber:"1",departure:"07:00",days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,motionMode:"performance"}]};const parked={...stand,position:points[0],heading:90},initial={...startDispatch(profile,time),gateState:{occupied:[{airportId:1,aircraftId:1,stand:parked}],reservations:[]}};const env={speedBasedDefault:true,stands:{1:[parked]},ground:{1:data},runways:{1:[{le:"18",he:"36",lePoint:entry,hePoint:opposite,lengthFt:10000,surface:"ASP"}]},winds:{},wall:time};const d=advanceDispatch(profile,initial,time+3600000,env);assert.equal(d.flights[0].aircraftId,null);assert.match(d.flights[0].reason,/Taxi-out blocked/);assert.equal(d.tails[0].last,null);assert.equal(d.tails[0].location.id,origin.id);assert.equal(d.gateState.occupied[0].stand.id,parked.id);assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(d)),fleet),d);});

test("dispatcher tries a second compatible parked aircraft when the first has no taxi path",()=>{const time=Date.UTC(2026,11,7,6),origin={id:1,ident:"AAAA",name:"Airport A",icao:"AAAA",iata:"",lat:48,lng:10,zone:"UTC"},destination={...origin,id:2,ident:"BBBB",icao:"BBBB",lng:12};const fleet=[{id:1,modelId:"a318-100",location:origin,acquiredAt:time,registration:"D-TEST"},{id:2,modelId:"a318-100",location:origin,acquiredAt:time,registration:"D-ALT"}],profile={airlineIcao:"DLH",homebase:origin,fleet,routes:[{id:1,origin,destination,flightNumber:"1",departure:"07:00",days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,motionMode:"performance"}]};const parked={...stand,position:points[0],heading:90},bad={...parked,id:"node/99",label:"G99"},state={...startDispatch(profile,time),gateState:{occupied:[{airportId:1,aircraftId:1,stand:bad},{airportId:1,aircraftId:2,stand:parked}],reservations:[]}},env={speedBasedDefault:true,stands:{1:[bad,parked]},ground:{1:data},runways:{1:[{le:"09",he:"27",lePoint:entry,hePoint:opposite,lengthFt:10000,surface:"ASP"}]},winds:{},wall:time};const next=advanceDispatch(profile,state,time+3600000,env);assert.equal(next.flights[0].aircraftId,2);assert.ok(next.flights[0].groundDeparture);assert.equal(next.gateState.occupied.find(x=>x.aircraftId===1).stand.id,bad.id);});

test("blocked taxi departure retries within the dispatch window without duplicate history or teleport",()=>{
 const time=Date.UTC(2026,11,7,6),origin={id:1,ident:"AAAA",name:"Airport A",icao:"AAAA",iata:"",lat:48,lng:10,zone:"UTC"},destination={...origin,id:2,ident:"BBBB",icao:"BBBB",lng:12};
 const fleet=[{id:1,modelId:"a318-100",location:origin,acquiredAt:time,registration:"D-TEST"}],profile={airlineIcao:"DLH",homebase:origin,fleet,routes:[{id:1,origin,destination,flightNumber:"1",departure:"07:00",days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true,motionMode:"performance"}]};
 const parked={...stand,position:points[0],heading:90},initial={...startDispatch(profile,time),gateState:{occupied:[{airportId:1,aircraftId:1,stand:parked}],reservations:[]}},env={speedBasedDefault:true,stands:{1:[parked]},ground:{1:data},runways:{1:[{le:"09",he:"27",lePoint:entry,hePoint:opposite,lengthFt:10000,surface:"ASP"}]},winds:{},wall:time},scheduled=time+3600000;
 const unavailable={...env,runways:{1:[]}},blocked=advanceDispatch(profile,initial,scheduled,unavailable);assert.equal(blocked.flights[0].aircraftId,null);assert.equal(blocked.gateState.occupied[0].stand.id,parked.id);
 const recovered=advanceDispatch(profile,blocked,scheduled+60000,env);assert.equal(recovered.flights.length,1);assert.equal(recovered.flights[0].aircraftId,1);assert.equal(recovered.flights[0].departure,scheduled+60000);assert.ok(recovered.flights[0].groundDeparture);assert.equal(positionOnFlight(recovered.flights[0],scheduled+60000).phase,"Pushback");assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(recovered)),fleet),recovered);
 const expired=advanceDispatch(profile,blocked,scheduled+46*60000,env);assert.equal(expired.flights[0].aircraftId,null);assert.equal(expired.gateState.occupied[0].stand.id,parked.id);
});

test("automatic departure ignores stored legacy paths and still rejects disconnected geometry",()=>{
 const common={direction:"departure",standId:stand.id,runwayId:"way/1",runwayNodeId:3,runwayEnd:"09",modelId:null,speedKt:20,wayIds:["way/2"]};
 const specific={...common,routeId:12,modelId:"a318-100",speedKt:25,wayIds:["way/2"]};
 const profile={airportPreferences:[{airportId:1,stands:[],taxiRoutes:[common,specific]}]};
 const auto=planGroundDeparture(data,{},1,"a318-100",stand,rw,null,12);
 assert.ok(auto);assert.equal(auto.ground.speedKt,22.5);
 assert.deepEqual(planGroundDeparture(data,profile,1,"a318-100",stand,rw,null,12),auto);
 assert.deepEqual(planGroundDeparture(data,profile,1,"a318-100",stand,rw,null,13),auto);
 assert.equal(planGroundDeparture(data,{},1,"a318-100",stand,rw,specific).ground.speedKt,25);
 assert.equal(planGroundDeparture(data,{},1,"a318-100",stand,rw,common).ground.speedKt,20);
 assert.deepEqual(profile.airportPreferences[0].taxiRoutes,[common,specific]);
 const bad={airportPreferences:[{airportId:1,stands:[],taxiRoutes:[{...specific,wayIds:["way/999"]}]}]};
 const fallback=planGroundDeparture(data,bad,1,"a318-100",stand,rw,null,12);assert.ok(fallback);assert.equal(fallback.ground.speedKt,22.5);
 assert.equal(planGroundDeparture({...data,graph:{...data.graph,edges:[]}},bad,1,"a318-100",stand,rw,null,12),null);
});

test("multiple collectors select the shortest valid departure path regardless of stored order",()=>{
 const alternate={...data,features:[...data.features,{id:"way/4",kind:"taxiway",nodeIds:[1,5,6,3]}],graph:{...data.graph,nodes:{...data.graph.nodes,5:{lat:48.002,lon:10},6:{lat:48.002,lon:10.003}},edges:[...data.graph.edges,{from:1,to:5,kind:"taxiway",wayId:"way/4",lengthM:111},{from:5,to:6,kind:"taxiway",wayId:"way/4",lengthM:223},{from:6,to:3,kind:"taxiway",wayId:"way/4",lengthM:222}]}};
 const runway={...rw,operatingFlow:"09"};
 const run=ids=>planGroundDeparture(alternate,{airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],operatingRules:[{flow:"09",direction:"departure",runwayEnd:"09",standIds:[],modelIds:[],collectionWayIds:ids,wayIds:[]}]}]},1,"a318-100",stand,runway);
 const auto=run([]);assert.ok(auto);
 for(const ids of [["way/2"],["way/4"],["way/4","way/2"],["way/2","way/4"],["way/999","way/2"]])assert.deepEqual(run(ids),auto);
 const only=wayId=>({...alternate,graph:{...alternate.graph,edges:alternate.graph.edges.filter(e=>e.kind==="runway"||e.wayId===wayId)}});
 const short=planGroundDeparture(only("way/2"),{},1,"a318-100",stand,runway),long=planGroundDeparture(only("way/4"),{},1,"a318-100",stand,runway);
 assert.ok(short);assert.ok(long);assert.ok(short.path.distanceM<long.path.distanceM);
 assert.deepEqual(auto.path.nodes,short.path.nodes);assert.notDeepEqual(short.path.nodes,long.path.nodes);
});

test("ground plan reuse survives equivalent validated profile objects and invalidates on changed inputs",()=>{
 const first=planGroundDeparture(data,{},1,"a318-100",stand,rw);
 assert.ok(first);assert.equal(planGroundDeparture(data,{},1,"a318-100",{...stand},{...rw}),first);
 assert.notEqual(planGroundDeparture({...data},{},1,"a318-100",stand,rw),first);
 assert.notEqual(planGroundDeparture(data,{},1,"a319-100",stand,rw),first);
});
