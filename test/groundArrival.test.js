import test from "node:test";import assert from "node:assert/strict";
import {buildSmoothGroundPlan,smoothGroundPosition} from "../src/smoothGroundMotion.js";
import {planGroundArrival,chooseGroundArrival,validateGroundArrival,groundArrivalPosition} from "../src/groundArrival.js";
import {cruisePredictions,PERFORMANCE_VERSION,validateMotionProfile} from "../src/flightPerformance.js";
import {positionOnFlight,advanceDispatch,validateDispatch,startDispatch,dispatchView} from "../src/dispatcher.js";
import {offset,distance,bearing} from "../src/runwayPlanning.js";
const t=Date.UTC(2026,11,4,10),origin={id:1,ident:"AAAA",icao:"AAAA",iata:"",name:"Airport A",lat:48,lng:8,zone:"UTC",elevationFt:100},destination={...origin,id:2,ident:"BBBB",icao:"BBBB",lng:10};
const a={lat:48,lng:10},exit=offset(a,90,1),opp=offset(a,90,1.8),b=offset(exit,0,.1),c=offset(b,90,.08),d=offset(c,0,.025),rw={ident:"09",threshold:a,opposite:opp,heading:bearing(a,opp),lengthFt:10937},coord=p=>({lat:p.lat,lon:p.lng});
const stand={id:"way/3",label:"G1",remote:false,maxWingspanM:40,parkingVersion:2,terminalNear:true,position:d,heading:bearing(c,d),nodeId:3,accessPath:[d,c]};
const data={features:[{id:"way/1",kind:"runway",ref:"09/27",nodeIds:[5,1,6]},{id:"way/2",kind:"taxiway"},{id:stand.id,kind:"parking_position"}],graph:{nodes:{1:coord(exit),2:coord(b),3:coord(c),5:coord(a),6:coord(opp)},edges:[{from:1,to:2,kind:"taxiway",wayId:"way/2",lengthM:185},{from:2,to:3,kind:"taxiway",wayId:"way/2",lengthM:148}],positions:[{featureId:stand.id,connectedNodeIds:[3]}]}};
const fleet=[{id:1,modelId:"a319-100",location:origin,registration:"D-TEST",acquiredAt:t}],profile={fleet,homebase:origin,routes:[{id:1,origin,destination,flightNumber:"1",departure:"10:00",timeBasis:"utc",days:[0,1,2,3,4,5,6],modelIds:["a319-100"],blockMinutes:60,enabled:true,motionMode:"performance"}]};
test("arrival path uses runway exit, mapped lead-in and ends stopped with continuous speed",()=>{const g=planGroundArrival(data,profile,2,"a319-100",stand,rw,100);assert.ok(g);const plan=buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version);assert.equal(g.version,3);assert.ok(Math.abs(plan.entrySpeedKt-30)<1e-8);assert.ok(Math.abs(g.entrySpeedKt-30)<1e-8);assert.ok(plan.segments.every(s=>s.phase==="Taxi-in"));assert.equal(plan.segments.at(-1).v1,0);assert.ok(distance(smoothGroundPosition(plan,plan.durationMs),d)<.00001);for(let i=1;i<plan.segments.length;i++)assert.ok(Math.abs(plan.segments[i].v0-plan.segments[i-1].v1)<1e-8);const runwayPlan={departureLocked:true,arrivalLocked:true,departure:null,arrival:rw},motion=cruisePredictions(origin,destination,"a319-100",runwayPlan,g)[0],f={origin,destination,departure:t,arrival:t+motion.durationMs+g.durationMs,runwayPlan,motionProfile:{version:PERFORMANCE_VERSION,modelId:"a319-100",cruiseFt:motion.cruiseFt},groundArrival:g,gates:{arrival:stand,status:"reserved"}};const handoff=f.arrival-g.durationMs,prev=positionOnFlight(f,handoff-1),next=positionOnFlight(f,handoff);assert.equal(prev.phase,"Landing");assert.equal(next.phase,"Taxi-in");assert.ok(distance(prev,next)<.00002);assert.ok(Math.abs(prev.groundSpeedKt-next.groundSpeedKt)<.05);assert.equal(groundArrivalPosition(f,f.arrival).groundSpeedKt,0);assert.deepEqual(validateGroundArrival(g,f),g);assert.deepEqual(validateMotionProfile(f.motionProfile,f),f.motionProfile);});
test("dispatcher reserves destination for entire taxi-in and starts turnaround on arrival",()=>{const env={ground:{2:data},stands:{2:[stand]},runways:{2:[{le:"09",he:"27",lePoint:a,hePoint:opp,lengthFt:10937,surface:"ASP"}]},winds:{},wall:t,speedBasedDefault:true};let state=advanceDispatch(profile,startDispatch(profile,t),t,env);const f=state.flights[0];assert.ok(f.groundArrival&&!f.groundArrival.blocked);assert.equal(state.gateState.reservations.length,1);assert.equal(state.gateState.reservations[0].eta,f.arrival);assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(state)),fleet),state);state=advanceDispatch(profile,state,f.arrival,env);assert.equal(state.gateState.occupied[0].stand.id,stand.id);assert.ok(state.tails[0].readyAt>f.arrival);const missing=advanceDispatch(profile,startDispatch(profile,t),t,{...env,stands:{2:[]}});assert.equal(missing.flights[0].aircraftId,null);assert.match(missing.flights[0].reason,/destination BBBB has no connected/);assert.equal(missing.tails[0].location.id,origin.id);const recovered=advanceDispatch(profile,missing,t+60000,env);assert.equal(recovered.flights.length,1);assert.equal(recovered.flights[0].aircraftId,1);assert.ok(recovered.flights[0].groundArrival&&!recovered.flights[0].groundArrival.blocked);});

test("last mapped flight remains parked at the exact on-block stand, including before checkpoint and after reload",()=>{
 const env={ground:{2:data},stands:{2:[stand]},runways:{2:[{le:"09",he:"27",lePoint:a,hePoint:opp,lengthFt:10937,surface:"ASP"}]},winds:{},wall:t,speedBasedDefault:true};
 let state=advanceDispatch(profile,startDispatch(profile,t),t,env);const f=state.flights[0];assert.ok(f.groundArrival&&!f.groundArrival.blocked);
 state=advanceDispatch(profile,state,f.arrival-1000,env);
 const before=dispatchView({...profile,dispatch:state},f.arrival-1,state);assert.equal(before.markers[0].phase,"Taxi-in");
 const onblock=dispatchView({...profile,dispatch:state},f.arrival,state);assert.equal(onblock.markers.length,1);assert.equal(onblock.markers[0].phase,"Arrival service");assert.ok(onblock.markers[0].turnaround.label);assert.equal(onblock.markers[0].number,"D-TEST");assert.equal(onblock.gateState.occupied[0].stand.id,stand.id);assert.equal(onblock.gateState.reservations.length,0);
 const noRoutes={...profile,routes:[]};
 state=advanceDispatch(noRoutes,state,f.arrival,env);
 const ready=state.tails[0].readyAt;
 const invalidCatalog={...env,stands:{2:[{...stand,position:undefined,heading:undefined,accessPath:undefined}]}};
 state=advanceDispatch(noRoutes,state,ready+86400000,invalidCatalog);
 state=validateDispatch(JSON.parse(JSON.stringify(state)),fleet);
 const view=dispatchView({...noRoutes,dispatch:state},state.cursor,state);
 assert.equal(view.markers.length,1);assert.equal(view.markers[0].phase,"Parked");assert.equal(view.markers[0].registration,"D-TEST");assert.equal(view.markers[0].groundSpeedKt,0);assert.ok(distance(view.markers[0],d)<.00001);assert.equal(view.gateState.occupied[0].aircraftId,1);
 const lost={...state,gateState:{occupied:[],reservations:[]},flights:[]};
 const recovered=advanceDispatch(noRoutes,lost,state.cursor+60000);
 assert.equal(recovered.gateState.occupied[0].stand.id,stand.id);
 const moved={...stand,id:"way/99",label:"G99",position:offset(d,90,.01),accessPath:[offset(d,90,.01),c]};
 const manual={...state,gateState:{occupied:[{airportId:2,aircraftId:1,stand:moved}],reservations:[]}};
 assert.equal(dispatchView({...noRoutes,dispatch:manual},manual.cursor,manual).markers[0].standLabel,"G99");
});

test("new arrivals start runway exit at 30 kt; legacy snapshots retain original motion",()=>{const g=planGroundArrival(data,profile,2,"a319-100",stand,rw,100);assert.ok(g);const plan=buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true,null,g.version);const legacy=buildSmoothGroundPlan(g.points,g.speedKt,g.modelId,true);assert.equal(g.version,3);assert.ok(Math.abs(smoothGroundPosition(plan,0).groundSpeedKt-30)<1e-8);assert.ok(legacy.entrySpeedKt<=12);assert.ok(plan.segments.some(s=>s.p.cap>25*.514444));assert.equal(plan.segments.at(-1).v1,0);assert.ok(Math.abs(distance(g.points[0],g.points[1])*1852-220)<.01);const old={...g,version:1,entrySpeedKt:legacy.entrySpeedKt,durationMs:legacy.durationMs};const f={runwayPlan:{arrival:rw},motionProfile:{modelId:g.modelId},gates:{arrival:stand,status:"reserved"}};assert.deepEqual(validateGroundArrival(old,f),old);});

test("automatic arrival ignores stored legacy paths, including invalid and flight-specific paths",()=>{
 const common={direction:"arrival",standId:stand.id,runwayId:"way/1",runwayNodeId:1,runwayEnd:"09",modelId:null,speedKt:20,wayIds:["way/2"]},specific={...common,routeId:15,modelId:"a319-100",speedKt:25};
 const p={...profile,airportPreferences:[{airportId:2,stands:[],taxiRoutes:[common,specific]}]};
 const automatic=planGroundArrival(data,profile,2,"a319-100",stand,rw,100,15);
 assert.ok(automatic);assert.equal(automatic.speedKt,22.5);
 assert.deepEqual(planGroundArrival(data,p,2,"a319-100",stand,rw,100,15),automatic);
 assert.deepEqual(planGroundArrival(data,p,2,"a319-100",stand,rw,100,16),automatic);
 assert.deepEqual(p.airportPreferences[0].taxiRoutes,[common,specific]);
 const invalid={...p,airportPreferences:[{airportId:2,stands:[],taxiRoutes:[{...specific,wayIds:["way/999"]}]}]};
 assert.equal(planGroundArrival(data,invalid,2,"a319-100",stand,rw,100,15).speedKt,22.5);
});

test("arrival evaluates alternative collectors at the same runway exit",()=>{
 const extra=offset(exit,0,.18),extra2=offset(extra,90,.16),extra3=offset(extra2,180,.08);
 const alternate={...data,features:[...data.features,{id:"way/4",kind:"taxiway",nodeIds:[1,7,8,9,3]}],graph:{...data.graph,nodes:{...data.graph.nodes,7:coord(extra),8:coord(extra2),9:coord(extra3)},edges:[...data.graph.edges.map(e=>({...e,oneway:"yes"})),{from:1,to:7,kind:"taxiway",wayId:"way/4",lengthM:333,oneway:"yes"},{from:7,to:8,kind:"taxiway",wayId:"way/4",lengthM:296,oneway:"yes"},{from:8,to:9,kind:"taxiway",wayId:"way/4",lengthM:148,oneway:"yes"},{from:9,to:3,kind:"taxiway",wayId:"way/4",lengthM:148,oneway:"yes"}]}};
 const run=ids=>planGroundArrival(alternate,{...profile,airportPreferences:[{airportId:2,stands:[],taxiRoutes:[],operatingRules:[{flow:"09",direction:"arrival",runwayEnd:"09",standIds:[],modelIds:[],collectionWayIds:ids,wayIds:[]}]}]},2,"a319-100",stand,{...rw,operatingFlow:"09"},100);
 const automatic=run([]);assert.ok(automatic);
 for(const ids of [["way/2"],["way/4"],["way/4","way/2"],["way/2","way/4"],["way/999","way/2"]])assert.deepEqual(run(ids),automatic);
 const only=wayId=>({...alternate,graph:{...alternate.graph,edges:alternate.graph.edges.filter(e=>e.wayId===wayId)}});
 const short=planGroundArrival(only("way/2"),profile,2,"a319-100",stand,rw,100),long=planGroundArrival(only("way/4"),profile,2,"a319-100",stand,rw,100);
 assert.ok(short);assert.ok(long);assert.ok(short.durationMs<long.durationMs);
 assert.deepEqual(automatic.points,short.points);
 assert.notDeepEqual(short.points,long.points);
 assert.equal(planGroundArrival({...alternate,graph:{...alternate.graph,edges:[]}},profile,2,"a319-100",stand,rw,100),null);
});

test("missing destination infrastructure is a pre-departure wait, and retries with downloaded data",()=>{
 const env={requireMappedArrival:true,ground:{2:data},stands:{2:[stand]},runways:{2:[{le:"09",he:"27",lePoint:a,hePoint:opp,lengthFt:10937,surface:"ASP"}]},winds:{},wall:t,speedBasedDefault:true};
 const state=advanceDispatch(profile,startDispatch(profile,t),t,{...env,ground:{},stands:{}});
 assert.equal(state.flights[0].aircraftId,null);
 assert.match(state.flights[0].reason,/destination BBBB infrastructure not downloaded/);
 assert.equal(state.tails[0].location.id,origin.id);
 const next=advanceDispatch(profile,state,t+60000,env);
 assert.equal(next.flights.length,1);assert.equal(next.flights[0].aircraftId,1);
 assert.ok(next.flights[0].groundArrival&&!next.flights[0].groundArrival.blocked);
});

test("total arrival time prefers a later connected exit over an earlier long taxi detour",()=>{
 const later=offset(a,90,1.3),mid=offset(later,0,.1),gate=offset(mid,0,.025),far1=offset(exit,0,.5),far2=offset(far1,90,.3);
 const target={...stand,nodeId:8,position:gate,heading:bearing(mid,gate),accessPath:[gate,mid]};
 const edge=(from,to,wayId,nodes)=>({from,to,kind:"taxiway",wayId,lengthM:distance({lat:nodes[from].lat,lng:nodes[from].lon},{lat:nodes[to].lat,lng:nodes[to].lon})*1852});
 const nodes={1:coord(exit),5:coord(a),6:coord(opp),7:coord(later),8:coord(mid),9:coord(far1),10:coord(far2)};
 const fixture={features:[{id:"way/1",kind:"runway",ref:"09/27",nodeIds:[5,1,7,6]},{id:"way/2",kind:"taxiway"},{id:"way/4",kind:"taxiway"},{id:target.id,kind:"parking_position"}],graph:{nodes,edges:[edge(1,9,"way/2",nodes),edge(9,10,"way/2",nodes),edge(10,8,"way/2",nodes),edge(7,8,"way/4",nodes)],positions:[{featureId:target.id,connectedNodeIds:[8]}]}};
 const selected=planGroundArrival(fixture,profile,2,"a319-100",target,rw,100);
 assert.ok(selected);assert.ok(distance(selected.points[1],later)<.00001);
 const old={...selected,version:2},legacy=buildSmoothGroundPlan(old.points,old.speedKt,old.modelId,true,null,2);
 assert.equal(legacy.durationMs,old.durationMs);
 const runwayPlan={departureLocked:true,arrivalLocked:true,departure:null,arrival:rw};
 const modern=cruisePredictions(origin,destination,"a319-100",runwayPlan,selected)[0],previous=cruisePredictions(origin,destination,"a319-100",runwayPlan,old)[0];
 assert.ok(modern&&previous);
 const land=modern.segments.filter(s=>s.phase==="Landing");assert.equal(land.length,2);assert.ok(Math.abs(land.at(-1).v0-30)<1e-8);assert.ok(Math.abs(land.at(-1).v1-30)<1e-8);
 assert.equal(previous.segments.filter(s=>s.phase==="Landing").length,1);
});

test("arrival allocation skips a reachable stand that fails onward departure feasibility",()=>{
 const other={...stand,id:"way/33",label:"G2"};
 const fixture={...data,features:[...data.features,{id:other.id,kind:"parking_position"}],graph:{...data.graph,positions:[...data.graph.positions,{featureId:other.id,connectedNodeIds:[3]}]}};
 const gateState={stands:[stand,other],occupied:[],reservations:[]};
 const chosen=chooseGroundArrival(fixture,profile,destination,fleet[0],rw,gateState,t,null,null,"rotation-check",1,false,s=>s.id===other.id);
 assert.equal(chosen.stand?.id,other.id);
 const blocked=chooseGroundArrival(fixture,profile,destination,fleet[0],rw,gateState,t,null,null,"rotation-check",1,false,()=>false);
 assert.equal(blocked.blocked,true);
});
