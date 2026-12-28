import test from "node:test";
import {AIRCRAFT,planningAircraft} from "../src/aircraft.js";
import assert from "node:assert/strict";
import {configurationRunwayEnds,configurationName,validateOperatingConfiguration,validateOperatingRule,activeOperatingFlow,operatingTaxiOptions,operatingStandIds,operatingStandRank,mergeOperatingTaxiOptions} from "../src/airportOperatingProfiles.js";
import {airportRunwaySelection,offset,validateRunwayChoice} from "../src/runwayPlanning.js";
import {changeAirportPreference,validateAirportPreferences} from "../src/airportPreferences.js";
import {computeTaxiRoute,taxiPreferenceOptions} from "../src/taxiRouting.js";
const airport={id:1,icao:"EDDF"},wall=Date.UTC(2026,11,5,8),p={lat:50,lng:8};
const runway=(le,he,h)=>({le,he,lePoint:p,hePoint:offset(p,h,2),lengthFt:13000,surface:"CON",closed:false});
const runways=[runway("07C","25C",70),runway("07R","25L",70),runway("07L","25R",70),runway("18","36",180)];
const environment=direction=>({wall,runways:{1:runways},winds:{1:{direction,speedKt:10,gustKt:null,observedAt:wall,raw:"SIM"}}});
const config=(flow,entries)=>({flow,runways:entries.map(([end,departure,arrival])=>({end,departure,arrival}))});
const east=config("07",[["07C",true,false],["07R",false,true],["18",true,false],["36",false,false]]);
const west=config("25",[["25C",true,false],["25L",false,true],["18",true,false],["36",false,false]]);
const rule={name:"Schengen A320 07C",flow:"07",direction:"departure",runwayEnd:"07C",standIds:["node/4"],collectionWayId:"way/3",wayIds:["way/2"],modelIds:["a320-200"]};
const arrival={...rule,name:"Schengen arrival",direction:"arrival",runwayEnd:"07R",wayIds:["way/2"]};
let profile={fleet:[],airportPreferences:[{airportId:1,stands:[],taxiRoutes:[],operatingConfigurations:[east,west],operatingRules:[rule,arrival]}]};
const select=(op,wind,h=70,prof=profile)=>airportRunwaySelection(airport,h,op,environment(wind),prof);
test("runway permissions independent of taxi rules, both operations share one wind flow",()=>{
 assert.deepEqual(select("departure",70).runways.map(r=>r.ident),["07C","18"]);
 assert.deepEqual(select("arrival",70).runways.map(r=>r.ident),["07R"]);
 assert.deepEqual(select("departure",250).runways.map(r=>r.ident),["25C","18"]);
 assert.deepEqual(select("arrival",250).runways.map(r=>r.ident),["25L"]);
 const empty={...profile,airportPreferences:[{...profile.airportPreferences[0],operatingRules:[]}]};
 assert.equal(select("arrival",70,250,empty).flow,"07");
 assert.deepEqual(select("arrival",70,250,empty).runways.map(r=>r.ident),["07R"]);
});
test("disabled runway never leaks through fallback, including airport-specific prohibitions",()=>{
 const closed={...profile,airportPreferences:[{...profile.airportPreferences[0],operatingConfigurations:[config("07",[["18",false,true],["36",true,true]])]}]};
 assert.deepEqual(select("arrival",70,70,closed).runways,[]);
 assert.deepEqual(select("departure",70,70,closed).runways,[]);
 assert.equal(select("departure",250,70,closed).restricted,true);
 assert.deepEqual(select("departure",250,70,closed).runways,[]);
});
test("calm or variable wind is stable across route headings and runway flow persists",()=>{
 assert.equal(activeOperatingFlow([west,east],null,250),"07");
 assert.equal(activeOperatingFlow([east,west],{direction:null,speedKt:5},70),"07");
 const r=select("departure",70).runways[0];assert.equal(validateRunwayChoice(r).operatingFlow,"07");
});
test("several subprofiles per runway, stand and aircraft type are isolated",()=>{
 const extra={...rule,name:"All other gates",standIds:["node/5"],collectionWayId:null,wayIds:[],modelIds:[]};
 const prof={...profile,airportPreferences:[{...profile.airportPreferences[0],operatingRules:[rule,arrival,extra]}]};
 const rw={ident:"07C",operatingFlow:"07"};
 assert.deepEqual(operatingTaxiOptions(prof,1,"departure",rw,"node/4","a320-200"),[]);
 assert.deepEqual(operatingStandIds(prof,1,"departure",rw,"a320-200"),["node/4","node/5"]);
 assert.equal(operatingStandRank(prof,1,"departure",rw,"node/4","a320-200"),2);
 assert.deepEqual(operatingTaxiOptions(prof,1,"departure",rw,"node/4","a319-100"),[]);
 assert.deepEqual(operatingTaxiOptions(prof,1,"departure",rw,"node/5","a319-100"),[]);
 assert.deepEqual(operatingStandIds(prof,1,"departure",rw,"a319-100"),["node/5"]);
 assert.equal(operatingStandRank(prof,1,"departure",rw,"node/4","a319-100"),0);
 assert.deepEqual(operatingTaxiOptions(prof,1,"arrival",{ident:"07R",operatingFlow:"07"},"node/4","a320-200"),[]);
 assert.deepEqual(operatingStandIds(prof,1,"arrival",{ident:"07R",operatingFlow:"07"},"a320-200"),["node/4"]);
 assert.deepEqual(operatingTaxiOptions(prof,1,"departure",{ident:"07C",operatingFlow:"25"},"node/4","a320-200"),[]);
});
test("profile edits persist without removing old defaults; invalid permissions rejected",()=>{
 let p={fleet:[]};
 p=changeAirportPreference(p,{type:"saveOperatingConfiguration",airportId:1,config:east});
 p=changeAirportPreference(p,{type:"saveOperatingConfiguration",airportId:1,config:west});
 p=changeAirportPreference(p,{type:"saveOperatingRule",airportId:1,rule:{...rule,modelIds:[]}});
 assert.deepEqual(validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences))),p.airportPreferences);
 assert.throws(()=>changeAirportPreference(p,{type:"saveOperatingRule",airportId:1,rule:{...rule,direction:"arrival",modelIds:[]}}));
 assert.throws(()=>validateOperatingConfiguration({...east,runways:[...east.runways,east.runways[0]]}));
 assert.throws(()=>validateOperatingRule({...rule,wayIds:[rule.collectionWayId]}));
 assert.throws(()=>changeAirportPreference(p,{type:"removeOperatingConfiguration",airportId:1,flow:"07",confirmed:true}));
});
test("legacy collection preferences stay inactive; automatic routing rejects an impossible reversal",()=>{
 const n=Object.fromEntries([1,2,3,4,5,6].map(id=>[id,{lat:48,lon:11+id*.001}]));
 const edge=(from,to,lengthM,wayId,kind="taxiway")=>({from,to,lengthM,wayId,kind,oneway:""});
 const data={features:[{id:"way/1",kind:"runway",nodeIds:[1,6],area:false},{id:"way/2",kind:"taxiway",nodeIds:[1,2],area:false},{id:"way/3",kind:"taxiway",nodeIds:[2,3],area:false},{id:"way/4",kind:"taxiway",nodeIds:[3,4],area:false},{id:"way/5",kind:"taxiway",nodeIds:[1,5,4],area:false},{id:"node/4",kind:"parking_position",nodeIds:[4]}],graph:{nodes:n,positions:[{featureId:"node/4",connectedNodeIds:[4]}],edges:[edge(1,6,100,"way/1","runway"),edge(1,2,100,"way/2"),edge(2,3,100,"way/3"),edge(3,4,100,"way/4"),edge(1,5,50,"way/5"),edge(5,4,50,"way/5")]}};
 const req={direction:"departure",runwayId:"way/1",runwayEnd:"07C",runwayNodeId:1,standId:"node/4",modelId:"a320-200"};
 const options=mergeOperatingTaxiOptions(taxiPreferenceOptions([],req),operatingTaxiOptions(profile,1,"departure",{ident:"07C",operatingFlow:"07"},req.standId,req.modelId));
 const path=o=>computeTaxiRoute(data,{...req,routeMode:o.mode,wayIds:o.wayIds,speedKt:o.speedKt});
 assert.equal(options.length,1);
 // The original synthetic node 5 lies east of stand 4, so 4→5→1
 // reverses heading by almost 180 degrees. A shorter distance is not a
 // physically usable taxi path under the existing 135-degree limit.
 assert.deepEqual(path(options[0]).nodes,[4,3,2,1]);
 assert.equal(path(options[0]).smartRouting,true);
 // Explicit historical collector geometry can still be inspected by the router.
 assert.deepEqual(path({mode:"full",wayIds:["way/3","way/2"],speedKt:22.5}).nodes,[4,3,2,1]);
 assert.deepEqual(path(options.at(-1)).nodes,[4,3,2,1]);
 // A separate immutable graph with a genuine forward shortcut must still
 // choose the shorter feasible route; legacy collector remains inactive.
 const feasible={...data,graph:{...data.graph,nodes:{...n,5:{lat:48.0001,lon:11.0025}}}};
 const direct=computeTaxiRoute(feasible,{...req,routeMode:options[0].mode,wayIds:options[0].wayIds,speedKt:options[0].speedKt});
 assert.deepEqual(direct.nodes,[4,5,1]);
 assert.equal(direct.distanceM,100);
});

test("configuration display name is free text and renaming preserves flow and taxi rules",()=>{
 let p={fleet:[]};
 p=changeAirportPreference(p,{type:"saveOperatingConfiguration",airportId:1,config:east});
 p=changeAirportPreference(p,{type:"saveOperatingRule",airportId:1,rule:{...rule,modelIds:[]}});
 assert.equal(configurationName(p.airportPreferences[0].operatingConfigurations[0]),"07 Operations");
 p=changeAirportPreference(p,{type:"saveOperatingConfiguration",airportId:1,config:{...east,name:"  Ostbetrieb – Schengen  "}});
 const saved=validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences)))[0];
 assert.equal(saved.operatingConfigurations.length,1);
 assert.equal(saved.operatingConfigurations[0].name,"Ostbetrieb – Schengen");
 assert.equal(saved.operatingConfigurations[0].flow,"07");
 assert.equal(saved.operatingRules[0].flow,"07");
 assert.equal(select("departure",70,70,p).flow,"07");
 assert.throws(()=>validateOperatingConfiguration({...east,name:"   "}));
 assert.throws(()=>validateOperatingConfiguration({...east,name:"x".repeat(61)}));
});
test("runway configuration uses only unique open ends from the selected airport catalogue",()=>{
 assert.deepEqual(configurationRunwayEnds([{le:"08L",he:"26R"},{le:"08R",he:"26L"},{le:"08L",he:"26R"},{le:"09",he:"27",closed:true},{le:"H1",he:""}]),["08L","08R","26L","26R"]);
 assert.deepEqual(configurationRunwayEnds([{le:"07",he:"25"}]),["07","25"]);
 assert.deepEqual(configurationRunwayEnds(null),[]);
});

test("airport planning offers the complete purchasable catalogue independent of ownership",()=>{
 const available=planningAircraft();
 assert.deepEqual(available.map(a=>a.id),AIRCRAFT.filter(a=>a.marketEligible).map(a=>a.id));
 assert.ok(available.some(a=>a.id==="a380-800"));
 assert.ok(available.some(a=>a.id==="777f"));
 assert.ok(!available.some(a=>a.id==="fa-18e"));
 assert.deepEqual(planningAircraft("A350").map(a=>a.id).sort(),["a350-1000","a350-900","a350-900ulr"]);
});
test("future fleet aircraft profiles save and restore with no aircraft owned",()=>{
 let p={fleet:[]};
 p=changeAirportPreference(p,{type:"saveOperatingConfiguration",airportId:1,config:east});
 const future={...rule,name:"Future widebody fleet",modelIds:["a350-900","a380-800","777f"]};
 p=changeAirportPreference(p,{type:"saveOperatingRule",airportId:1,rule:future});
 const saved=validateAirportPreferences(JSON.parse(JSON.stringify(p.airportPreferences)),[]);
 assert.deepEqual(saved[0].operatingRules[0].modelIds,future.modelIds);
 assert.equal(p.fleet.length,0);
 assert.throws(()=>changeAirportPreference(p,{type:"saveOperatingRule",airportId:1,rule:{...future,name:"Invalid",modelIds:["fa-18e"]}}),/Invalid aircraft type/);
});

test("multiple legacy collectors persist independently without becoming active routing options",()=>{
 const multi={...rule,collectionWayIds:["way/3","way/5"]};
 const stored=validateOperatingRule(multi);
 assert.deepEqual(stored.collectionWayIds,["way/3","way/5"]);
 assert.deepEqual(validateOperatingRule(JSON.parse(JSON.stringify(stored))),stored);
 const prof={...profile,airportPreferences:[{...profile.airportPreferences[0],operatingRules:[stored,{...stored,direction:"arrival",runwayEnd:"07R"}]}]};
 const out=operatingTaxiOptions(prof,1,"departure",{ident:"07C",operatingFlow:"07"},"node/4","a320-200");
 assert.deepEqual(out,[]);
 assert.deepEqual(operatingTaxiOptions(prof,1,"arrival",{ident:"07R",operatingFlow:"07"},"node/4","a320-200"),[]);
 assert.deepEqual(prof.airportPreferences[0].operatingRules[0].collectionWayIds,["way/3","way/5"]);
 assert.deepEqual(prof.airportPreferences[0].operatingRules[1].collectionWayIds,["way/3","way/5"]);
 assert.throws(()=>validateOperatingRule({...multi,collectionWayIds:["way/3","way/3"]}));
 assert.throws(()=>validateOperatingRule({...multi,wayIds:["way/5"]}));
 assert.equal(validateOperatingRule(rule).collectionWayIds,undefined);
});

test("runway failure distinguishes missing catalogue, explicit disabled permission and unavailable flow",()=>{
 const closed={...profile,airportPreferences:[{...profile.airportPreferences[0],operatingConfigurations:[config("07",[["07C",false,true]])]}]};
 assert.equal(select("departure",70,70,closed).block,"no runway enabled");
 const opposite=select("departure",250,70,closed);
 assert.equal(opposite.block,"no wind-compatible configured flow");assert.deepEqual(opposite.configuredFlows,["07"]);
 const missing=airportRunwaySelection(airport,70,"departure",{...environment(70),runways:{}},profile);
 assert.equal(missing.block,"runway catalogue not loaded");
 const invalid={...profile,airportPreferences:[{...profile.airportPreferences[0],operatingConfigurations:[config("07",[["07L",true,false]])]}]};
 assert.equal(select("departure",70,70,invalid).block,"permitted runway unavailable");assert.deepEqual(select("departure",70,70,invalid).allowedEnds,["07L"]);
});

test("type restrictions are operation-specific, preferences rank eligible runways and EDDF northern restrictions apply without a profile",()=>{
 const cfg=validateOperatingConfiguration({flow:"07",runways:[{end:"07L",departure:false,arrival:true},{end:"07R",departure:false,arrival:true,arrivalExcluded:["a320-200"]},{end:"07C",departure:true,arrival:true,arrivalPreferred:["a380-800"]},{end:"18",departure:true,arrival:false}]});
 assert.deepEqual(validateOperatingConfiguration(JSON.parse(JSON.stringify(cfg))),cfg);
 const prof={airportPreferences:[{airportId:1,operatingConfigurations:[cfg]}]};
 const get=(id,p=prof)=>airportRunwaySelection(airport,70,"arrival",environment(70),p,id).runways.map(r=>r.ident);
 assert.ok(!get("a320-200").includes("07R"));assert.equal(get("a380-800")[0],"07C");
 for(const id of ["a380-800","747-400","md-11"]){assert.ok(!get(id).includes("07L"));assert.ok(!get(id,null).includes("07L"));}
 assert.throws(()=>validateOperatingConfiguration({flow:"07",runways:[{end:"07L",departure:false,arrival:true,arrivalExcluded:["bad"]}]}));
 assert.throws(()=>validateOperatingConfiguration({flow:"07",runways:[{end:"07L",departure:false,arrival:true,arrivalExcluded:["a320-200"],arrivalPreferred:["a320-200"]}]}));
});

test("opposite flow template uses paired runway records, retains cross runway and aircraft rules",async()=>{
 const {copyOperatingPermissions}=await import("../src/airportOperatingProfiles.js");
 const source={...east,runways:[...east.runways,{end:"07L",departure:false,arrival:true,arrivalExcluded:["a320-200"]}]};
 const rows=copyOperatingPermissions(source,"25",runways);
 assert.equal(rows.find(r=>r.end==="25C").departure,true);
 assert.equal(rows.find(r=>r.end==="25L").arrival,true);
 assert.deepEqual(rows.find(r=>r.end==="25R").arrivalExcluded,["a320-200"]);
 assert.equal(rows.find(r=>r.end==="18").departure,true);
 assert.equal(rows.find(r=>r.end==="07C").departure,false);
});

test("dedicated aircraft taxi profiles retain their scope but stay inactive during migration",()=>{
 const base={...rule,standIds:[],modelIds:[],wayIds:["way/2"]};
 const a={...base,name:"A320 departures",modelIds:["a320-200"]};
 const b={...base,name:"Widebody departures",modelIds:["a350-900"],wayIds:["way/5"]};
 const generic={...base,name:"General stand route",standIds:["node/4"]};
 const p={airportPreferences:[{airportId:1,operatingRules:[generic,a,b]}]};
 const options=id=>operatingTaxiOptions(p,1,"departure",{ident:base.runwayEnd,operatingFlow:base.flow},"node/4",id);
 for(const id of ["a320-200","a350-900","a380-800"])assert.deepEqual(options(id),[]);
 assert.deepEqual(p.airportPreferences[0].operatingRules.map(x=>[x.name,x.modelIds]),[[generic.name,[]],[a.name,["a320-200"]],[b.name,["a350-900"]]]);
 assert.equal(operatingStandRank(p,1,"departure",{ident:base.runwayEnd,operatingFlow:base.flow},"node/4","a380-800"),2);
});
