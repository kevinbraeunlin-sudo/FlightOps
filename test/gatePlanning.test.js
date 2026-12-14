import test from "node:test";import assert from "node:assert/strict";
import {selectStand,advanceGates,validateGateState,standCatalog} from "../src/gatePlanning.js";
const t=Date.UTC(2026,11,4,10),m=60000,a={id:1},b={id:2},g={id:"node/10",label:"G10",remote:false,maxWingspanM:36},h={id:"node/11",label:"G11",remote:false,maxWingspanM:36};
const fleet=[1,2,3].map(id=>({id,modelId:"a318-100",location:id===1?a:b,acquiredAt:t-60*m})),p={fleet,homebase:a};
const flight=(id,aircraftId,origin,destination,departure,arrival)=>({routeId:id,aircraftId,origin,destination,scheduled:departure,departure,arrival});
test("future release considered but reservation blocks another inbound",()=>{const occ=[{airportId:1,aircraftId:1,stand:g}],out=flight(1,1,a,b,t+5*m,t+60*m);assert.equal(selectStand(p,1,2,t+20*m,[g],occ,[],[out],null,t),g);assert.equal(selectStand(p,1,2,t+20*m,[g],occ,[],[],null,t),null);assert.equal(selectStand(p,1,3,t+20*m,[g,h],occ,[{airportId:1,stand:g,routeId:2,scheduled:t}], [out],null,t),h);});
test("20 minute reservation is exclusive and verified at arrival",()=>{const f1=flight(1,2,b,a,t-10*m,t+20*m),f2=flight(2,3,b,a,t-5*m,t+21*m),out=flight(3,1,a,b,t+5*m,t+60*m),prev={cursor:t-1,tails:[],gateState:{occupied:[{airportId:1,aircraftId:1,stand:g}],reservations:[]}};const pref={...p,routes:[{id:1,origin:b,destination:a,arrivalStandIds:[g.id]}]};const first=advanceGates(pref,prev,[f1,f2],t,{1:[g,h]},[out]);assert.equal(first.gateState.reservations[0].stand.id,g.id);const mid=advanceGates(p,{...prev,cursor:t,gateState:first.gateState},[...first.byKey.values()],t+m,{1:[g,h]},[out]);assert.equal(mid.gateState.reservations.length,2);assert.equal(new Set(mid.gateState.reservations.map(r=>r.stand.id)).size,2);const end=advanceGates(p,{...prev,cursor:t+m,gateState:mid.gateState},[...mid.byKey.values()],t+20*m,{1:[g,h]},[]);assert.equal(end.byKey.get("1:"+f1.scheduled).gates.status,"unavailable");assert.equal(end.gateState.occupied.filter(o=>o.airportId===1).length,1);assert.deepEqual(validateGateState(end.gateState,fleet),end.gateState);});
test("catalog uses physical stands and deduplicates labels",()=>{assert.equal(standCatalog({features:[{id:"node/1",kind:"gate",ref:"G1",geometry:[{}]},{id:"node/2",kind:"parking_position",ref:"G1",geometry:[{}]},{id:"way/3",kind:"parking_position",ref:"G1",geometry:[{}]}]}).length,1);});

import {startDispatch,advanceDispatch,validateDispatch} from "../src/dispatcher.js";
test("dispatcher saves distinct reservations, replays and releases stand on departure",()=>{
 const aa={id:1,ident:"AAAA",name:"Airport A",icao:"AAAA",iata:"",lat:48,lng:10,zone:"UTC"},bb={...aa,id:2,ident:"BBBB",icao:"BBBB",lng:12};
 const fleet=[1,2].map(id=>({id,modelId:"a318-100",location:bb,acquiredAt:t,registration:"D-TEST"+id})),profile={fleet,homebase:aa,airlineIcao:"DLH",routes:[1,2].map(id=>({id,origin:bb,destination:aa,flightNumber:String(id),departure:"10:05",days:[0,1,2,3,4,5,6],modelIds:["a318-100"],blockMinutes:60,enabled:true}))};
 const env={stands:{1:[g,h],2:[g,h]},wall:t,runways:{},winds:{}};
 let d=advanceDispatch(profile,startDispatch(profile,t),t+45*m,env);
 assert.equal(d.gateState.reservations.length,2);assert.equal(new Set(d.gateState.reservations.map(r=>r.stand.id)).size,2);
 d=validateDispatch(JSON.parse(JSON.stringify(d)),fleet);assert.equal(d.tails[0].last.gates.status,"reserved");
 d=advanceDispatch(profile,d,t+65*m,env);assert.equal(d.gateState.reservations.length,0);assert.equal(d.gateState.occupied.filter(o=>o.airportId===1).length,2);
 assert.deepEqual(validateDispatch(JSON.parse(JSON.stringify(d)),fleet),d);
});

test("assigned arrival gate profile ranks matching stands but never overrides occupancy or size",()=>{
 const profile={...p,routes:[{id:9,origin:b,destination:a,arrivalGateProfile:"Schengen"}],airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],gateProfiles:[{name:"Schengen",standIds:[h.id]}]}]};
 const select=(stands,occ=[],reservations=[])=>selectStand(profile,1,2,t,stands,occ,reservations,[],null,t,9);
 assert.equal(select([g,h]),h);
 assert.equal(select([g,h],[{airportId:1,aircraftId:1,stand:h}]),g);
 assert.equal(select([g,h],[],[{airportId:1,stand:h,routeId:22,scheduled:t}]),g);
 assert.equal(select([g,{...h,maxWingspanM:10}]),g);
 assert.ok([g,h].includes(selectStand(profile,1,2,t,[g,h],[],[],[],null,t,10)));
});

test("direct gate selections take precedence, prefer free members, allow unknown widebody capacity in normal mode",()=>{
 const unknown={...h,maxWingspanM:null},wide={...p,fleet:[{...fleet[0],modelId:"a350-900"}],routes:[{id:9,origin:b,destination:a,arrivalStandIds:[h.id]}]};
 const select=(stands,occ=[],reservations=[])=>selectStand(wide,1,1,t,stands,occ,reservations,[],null,t,9);
 assert.equal(select([{...g,maxWingspanM:null},unknown]),unknown);
 assert.equal(select([unknown],[],[{airportId:1,stand:unknown,routeId:2,scheduled:t}]),null);
 assert.equal(select([{...g,maxWingspanM:null},unknown],[],[{airportId:1,stand:unknown,routeId:2,scheduled:t}]).id,g.id);
 assert.equal(select([{...unknown,maxWingspanM:35}]),null);
});

import {changeAirportPreference,sharedAirportPreferences,attachSharedAirportPreferences,validateAirportPreferences,aircraftStandAllowed} from "../src/airportPreferences.js";
test("global aircraft allowed stands restrict all new assignments, including fallback; empty differs from automatic",()=>{
 const base={...p,routes:[{id:9,origin:b,destination:a,arrivalStandIds:[g.id]}]};
 const set=(profile,standIds)=>changeAirportPreference(profile,{type:"saveAircraftGateRules",airportId:1,modelIds:["a318-100"],standIds});
 const restricted=set(base,[h.id]);
 assert.equal(selectStand(restricted,1,1,t,[g,h],[],[],[],null,t,9),h);
 assert.equal(selectStand(restricted,1,1,t,[g],[],[],[],null,t,9),null);
 assert.equal(selectStand(set(base,[]),1,1,t,[g,h],[],[],[],null,t,9),null);
 assert.equal(selectStand(set(restricted,null),1,1,t,[g,h],[],[],[],null,t,9),g);
 const library=validateAirportPreferences(JSON.parse(JSON.stringify(sharedAirportPreferences(restricted.airportPreferences))));
 const other=attachSharedAirportPreferences({...base,airportPreferences:[]},library);
 assert.equal(aircraftStandAllowed(other,1,"a318-100",g.id),false);
 assert.equal(aircraftStandAllowed(other,1,"a320-200",g.id),true);
 assert.throws(()=>set(base,["bad"]));
});

import {standCapacitySuitable,suitable} from "../src/gatePlanning.js";
test("manual gate policy can include mapped but unconnected stands without making them operational",()=>{
 const stand={id:"way/100",label:"A20",remote:false,maxWingspanM:null,parkingVersion:2};
 const model={icao:"A20N",wingspanM:35.8};
 assert.equal(standCapacitySuitable(stand,model,true),true);
 assert.equal(suitable(stand,model,true),false);
 assert.equal(standCapacitySuitable({...stand,standCode:"B"},model,true),false);
 assert.equal(selectStand(p,1,1,t,[stand],[],[],[],null,t),null);
});

test("rotation departs from its actual mapped arrival stand, not its initial delivery stand, across a restored checkpoint",()=>{
 const g2={...h,label:"Return gate"},away={...g,id:"node/20",label:"Away gate"};
 const profile={...p,fleet:[fleet[0]],routes:[]};
 const out={...flight(1,1,a,b,t+5*m,t+65*m),groundArrival:{stand:away,blocked:false}};
 const back={...flight(2,1,b,a,t+155*m,t+215*m),groundArrival:{stand:g2,blocked:false}};
 const next={...flight(3,1,a,b,t+305*m,t+365*m),groundArrival:{stand:away,blocked:false}};
 const stands={1:[g,g2],2:[away]};
 const previous={cursor:t,tails:[],gateState:{occupied:[{airportId:1,aircraftId:1,stand:g}],reservations:[]}};
 const mid=advanceGates(profile,previous,[out,back],t+215*m,stands);
 assert.equal(mid.gateState.occupied[0].stand.id,g2.id);
 assert.equal(mid.byKey.get("2:"+back.scheduled).gates.departure.id,away.id);
 const restored=validateGateState(JSON.parse(JSON.stringify(mid.gateState)),profile.fleet);
 const end=advanceGates(profile,{...previous,cursor:t+215*m,gateState:restored},[...mid.byKey.values(),next],t+305*m,stands);
 assert.equal(end.byKey.get("3:"+next.scheduled).gates.departure.id,g2.id);
 assert.notEqual(end.byKey.get("3:"+next.scheduled).gates.departure.id,g.id);
 assert.equal(end.byKey.get("2:"+back.scheduled).gates.status,"released");
 assert.equal(end.gateState.occupied.length,0);
});

test("Hamburg-style named stop node and unnamed parking lead-in merge by exact shared endpoint",()=>{
 const join={lat:53.627379,lon:10.0016218},middle={lat:53.6275695,lon:10.0022484},end={lat:53.6277595,lon:10.0028778};
 const way={id:"way/1100859948",kind:"parking_position",ref:"",name:"",geometry:[join,middle,end],nodeIds:[10075114376,13174050528,6699394292],maxWingspanM:null};
 const named={id:"node/6699394292",kind:"parking_position",ref:"11",geometry:[end],nodeIds:[6699394292],maxWingspanM:36};
 const unrelated={id:"node/999",kind:"parking_position",ref:"99",geometry:[end],nodeIds:[999]};
 const taxiPoint={lat:53.6272,lon:10.0014};
 const data={airportId:2214,features:[named,way,unrelated],graph:{nodes:{10075114376:join,1:taxiPoint},edges:[{from:1,to:10075114376,kind:"taxiway"}],positions:[{featureId:way.id,connectedNodeIds:[10075114376]}]}};
 for(const features of [data.features,[...data.features].reverse()]){
  const list=standCatalog({...data,features},"EDDH");
  const actual=list.find(s=>s.id===way.id);
  assert.equal(actual.label,"11");assert.equal(actual.maxWingspanM,36);
  assert.deepEqual(actual.position,{lat:end.lat,lng:end.lon});assert.equal(actual.nodeId,10075114376);
  assert.equal(list.filter(s=>s.label==="11").length,1);assert.equal(list.length,2);
 }
 const noMatch=standCatalog({...data,features:[way,unrelated]},"EDDH");
 assert.equal(noMatch.find(s=>s.id===way.id).label,way.id);
 const explicit=standCatalog({...data,features:[{...way,ref:"12"},named]},"EDDH");
 assert.equal(explicit.find(s=>s.id===way.id).label,"12");
});

test("a named endpoint labels an ambiguous lead-in without enabling taxi routing",()=>{
 const a={lat:53.6,lon:10},b={lat:53.6003,lon:10},c={lat:53.6006,lon:10};
 const named={id:"node/1",kind:"parking_position",ref:"01A",nodeIds:[1],geometry:[a]};
 const way={id:"way/2",kind:"parking_position",nodeIds:[1,2,3],geometry:[a,b,c]};
 const data={features:[way,named],graph:{nodes:{2:b,3:c},edges:[],positions:[{featureId:way.id,connectedNodeIds:[2,3]}]}};
 const list=standCatalog(data,"EDDH");
 assert.equal(list.length,1);assert.equal(list[0].label,"01A");assert.equal(list[0].position,undefined);
 assert.equal(suitable(list[0],{icao:"A20N",wingspanM:35.8},true),false);
});

import {readFileSync} from "node:fs";
import {normalizeInfrastructure} from "../src/airportInfrastructure.js";
import {standRoutingSource} from "../src/standLeadIn.js";
test("Berlin named stop nodes use existing taxilane spurs, with the original stand identity",()=>{
 const raw=JSON.parse(readFileSync(new URL("./fixtures/eddb-parking-spurs.json",import.meta.url),"utf8"));
 const d=normalizeInfrastructure(raw,{id:301881,lat:52.3667,lng:13.5033,type:"large_airport"},0),list=standCatalog(d,"EDDB");
 for(const [label,id,join] of [["D01",9270618151,9270618152],["D02",9270618217,9270618218]]){
  const s=list.find(x=>x.label===label);assert.equal(s.id,"node/"+id);assert.equal(s.nodeId,join);assert.ok(s.position);assert.deepEqual(s.accessPath[0],s.position);
  assert.deepEqual(standRoutingSource(d,s).graph.positions.find(p=>p.featureId===s.id).connectedNodeIds,[join]);
  assert.deepEqual(d.graph.positions.find(p=>p.featureId===s.id).connectedNodeIds,[id]);
 }
 const f=d.features.find(x=>x.ref==="D01"&&x.kind==="parking_position"),bad={...d,graph:{...d.graph,edges:d.graph.edges.map(e=>e.from===f.nodeIds[0]||e.to===f.nodeIds[0]?{...e,oneway:"yes"}:e)}};
 assert.equal(standCatalog(bad,"EDDB").find(x=>x.label==="D01").position,undefined);
});

test("route-specific strict arrival gates never fall back to another terminal",()=>{
 const route={id:9,origin:b,destination:a,arrivalStandIds:[h.id],arrivalGateRestricted:true};
 const profile={...p,routes:[route]};
 const pick=(pr,stands,occ=[],reservations=[])=>selectStand(pr,1,2,t,stands,occ,reservations,[],null,t,9);
 assert.equal(pick(profile,[g,h]),h);
 assert.equal(pick(profile,[g,h],[{airportId:1,aircraftId:1,stand:h}]),null);
 assert.equal(pick(profile,[g,h],[],[{airportId:1,stand:h,routeId:22,scheduled:t}]),null);
 assert.equal(pick(profile,[g,{...h,maxWingspanM:10}]),null);
 assert.equal(pick({...profile,routes:[{...route,arrivalGateRestricted:false}]},[g]),g);
 assert.equal(pick({...profile,routes:[{...route,arrivalStandIds:undefined,arrivalGateProfile:"Missing"}]},[g,h]),null);
 const grouped={...profile,routes:[{...route,arrivalStandIds:undefined,arrivalGateProfile:"Terminal 2"}],airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],gateProfiles:[{name:"Terminal 2",standIds:[h.id]}]}]};
 assert.equal(pick(grouped,[g,h]),h);
 assert.equal(pick(grouped,[g]),null);
 assert.equal(pick({...grouped,airportPreferences:[{...grouped.airportPreferences[0],aircraftGateRules:[{modelId:"a318-100",standIds:[g.id]}]}]},[g,h]),null);
});
