import test from "node:test";
import assert from "node:assert/strict";
import {createState,transition} from "../src/clock.js";
import {validateState,makeExport,readExport} from "../src/storage.js";
import {getAircraft} from "../src/aircraft.js";
import {defaultCabin,updateCabin} from "../src/cabin.js";
import {airlineCabin,validateAirlineCabins} from "../src/airlineCabins.js";
import {normalizeRegistration,registrationKey,fleetInvestment,purchaseLiveries} from "../src/fleet.js";
const t=Date.UTC(2026,11,2),base={id:1,ident:"EDDM",icao:"EDDM",iata:"MUC",name:"Munich",lat:48.35,lng:11.78,zone:"Europe/Berlin"},other={...base,id:2,ident:"EDDF",icao:"EDDF",iata:"FRA",name:"Frankfurt",lat:50,lng:8};
function founded(difficulty="normal",withBase=true){let s=createState(t);for(const action of [{type:"selectAirline",airlineIcao:"AMX"},{type:"selectDifficulty",difficulty}])s=transition(s,action,t);s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},t);s=transition(s,{type:"selectDraftHomebase",homebase:base},t);s=transition(s,{type:"foundAirline"},t);if(!withBase)s.airlineProfile={...s.airlineProfile,homebase:null};return s;}
const model=getAircraft("737-800"),livery=purchaseLiveries(model,"AMX").find(x=>x.airline==="AMX").id;
const buy=(s,extra={})=>transition(s,{type:"purchaseAircraft",modelId:model.id,registration:"xa-abc",liveryId:livery,...extra},t);
test("legacy profiles migrate to empty fleet without changing finances",()=>{const s=founded();delete s.airlineProfile.fleet;assert.equal(validateState(s).airlineProfile.fleet.length,0);assert.equal(validateState(s).airlineProfile.balance,50000000);});
test("purchase deducts canonical price once and parks aircraft at homebase",()=>{const s=founded(),n=buy(s,{pricePaid:1});assert.equal(n.airlineProfile.balance,18000000);assert.equal(s.airlineProfile.balance,50000000);assert.equal(s.airlineProfile.fleet.length,0);assert.equal(n.airlineProfile.fleet[0].registration,"XA-ABC");assert.equal(n.airlineProfile.fleet[0].location.id,1);assert.equal(n.airlineProfile.fleet[0].status,"parked");assert.equal(fleetInvestment(n.airlineProfile.fleet),32000000);});
test("insufficient funds and duplicate punctuation variants are rejected",()=>{const s=buy(founded("easy"));assert.throws(()=>buy(s,{registration:"XAABC"}));assert.throws(()=>buy(founded("hardcore")));assert.equal(s.airlineProfile.fleet.length,1);});
test("no purchase without homebase, invalid registration, nonmarket aircraft or foreign livery",()=>{assert.throws(()=>buy(founded("normal",false)));assert.throws(()=>buy(founded(),{registration:"--"}));assert.throws(()=>buy(founded(),{modelId:"fa-18e",liveryId:null}));assert.throws(()=>buy(founded(),{liveryId:model.liveries.find(l=>l.airline==="AAL").id}));});
test("sandbox balance stays null and multiple aircraft get unique IDs",()=>{const s=buy(buy(founded("sandbox")),{registration:"XA-DEF"});assert.equal(s.airlineProfile.balance,null);assert.equal(s.airlineProfile.fleet.length,2);assert.equal(s.airlineProfile.fleet[1].id,2);});
test("hardcore can acquire a provisional CRJ-200 without invented livery",()=>{const s=buy(founded("hardcore"),{modelId:"crj-200",liveryId:null});assert.equal(s.airlineProfile.balance,4000000);assert.equal(s.airlineProfile.fleet[0].liveryId,null);});
test("founding homebase is locked and new aircraft remain delivered there",()=>{let s=buy(founded("easy"));assert.throws(()=>transition(s,{type:"setHomebase",homebase:other},t),/permanent/);s=buy(s,{registration:"XA-DEF"});assert.equal(s.airlineProfile.fleet[0].location.id,1);assert.equal(s.airlineProfile.fleet[1].location.id,1);});
test("livery edits preserve balance and identity",()=>{let s=buy(founded());s=transition(s,{type:"changeAircraftLivery",id:1,liveryId:null},t);assert.equal(s.airlineProfile.fleet[0].liveryId,null);assert.equal(s.airlineProfile.fleet[0].registration,"XA-ABC");assert.equal(s.airlineProfile.balance,18000000);});
test("backup roundtrip retains fleet and rejects altered balances and duplicates",()=>{const s=buy(founded()),r=readExport(JSON.parse(JSON.stringify(makeExport(s,t))),t,99);assert.equal(r.airlineProfile.fleet[0].pricePaid,32000000);assert.equal(r.airlineProfile.balance,18000000);assert.throws(()=>validateState({...s,airlineProfile:{...s.airlineProfile,balance:50000000}}));assert.throws(()=>validateState({...s,airlineProfile:{...s.airlineProfile,fleet:[...s.airlineProfile.fleet,...s.airlineProfile.fleet]}}));});
test("new game clears fleet and backup recovers previous ownership",()=>{const s=buy(founded()),n=transition(s,{type:"newGame",confirmed:true},t);assert.equal(n.airlineProfile,null);assert.equal(readExport(makeExport(s,t),t,99).airlineProfile.fleet.length,1);});
test("registration normalization is case-insensitive and hyphen-insensitive",()=>{assert.equal(normalizeRegistration(" xa-abc "),"XA-ABC");assert.equal(registrationKey("XA-ABC"),registrationKey("xaabc"));assert.throws(()=>normalizeRegistration("1234"));});

test("batch acquisition is atomic and options and templates persist",()=>{let s=founded("sandbox");const action={type:"purchaseAircraftBatch",modelId:"a320neo",registrations:["D-TEST","D-TESA"],liveryId:null,options:{engine:"pw1100",wingtip:"sharklet"}};assert.throws(()=>transition(s,{...action,registrations:["D-TEST","DTEST"]},t));assert.equal(s.airlineProfile.fleet.length,0);assert.throws(()=>transition(s,{...action,options:{engine:"bad",wingtip:"sharklet"}},t));s=transition(s,action,t);assert.equal(s.airlineProfile.fleet.length,2);assert.equal(s.airlineProfile.fleet[0].pricePaid,58350000);const a=s.airlineProfile.fleet[0];s=transition(s,{type:"saveAircraftTemplate",modelId:a.modelId,name:"Standard neo",cabin:a.cabin,options:a.options},t);const r=readExport(makeExport(s,t),t,99);assert.equal(r.airlineProfile.aircraftTemplates[0].options.engine,"pw1100");assert.equal(r.airlineProfile.fleet[1].purchaseBreakdown.total,58350000);});

test("operating configuration saves independently of dispatcher time, without changing aircraft or history",()=>{
 let s=buy(founded("sandbox"));
 s=transition(s,{type:"startDispatcher"},t);
 const original=JSON.stringify(s.airlineProfile.dispatch);
 s=transition(s,{type:"developer"},t);
 s=transition(s,{type:"advance",minutes:-60},t);
 const config={flow:"08",name:"East Operations",runways:[{end:"08L",departure:true,arrival:true},{end:"08R",departure:true,arrival:true},{end:"26L",departure:false,arrival:false},{end:"26R",departure:false,arrival:false}]};
 s=transition(s,{type:"saveOperatingConfiguration",airportId:base.id,config},t);
 assert.deepEqual(s.airlineProfile.airportPreferences[0].operatingConfigurations,[config]);
 assert.equal(JSON.stringify(s.airlineProfile.dispatch),original);
 const rule={name:"A320 family 08L",flow:"08",direction:"departure",runwayEnd:"08L",standIds:[],collectionWayId:null,wayIds:[],modelIds:[]};
 s=transition(s,{type:"saveOperatingRule",airportId:base.id,rule},t);
 assert.equal(JSON.stringify(s.airlineProfile.dispatch),original);
 const restored=readExport(JSON.parse(JSON.stringify(makeExport(s,t))),t,99);
 assert.deepEqual(restored.airlineProfile.airportPreferences[0].operatingConfigurations,[config]);
 assert.deepEqual(restored.airlineProfile.airportPreferences[0].operatingRules,[rule]);
 assert.equal(JSON.stringify(restored.airlineProfile.dispatch),original);
 assert.throws(()=>transition(s,{type:"saveOperatingConfiguration",airportId:base.id,config:{...config,name:""}},t),/Invalid configuration name/);
});
test("operating profile edits do not force a seven-day dispatcher catch-up before saving",()=>{
 let s=buy(founded("sandbox"));s=transition(s,{type:"startDispatcher"},t);
 const config={flow:"26",name:"West",runways:[{end:"26L",departure:true,arrival:true}]};
 const later=t+10*86400000;
 const saved=transition(s,{type:"saveOperatingConfiguration",airportId:base.id,config},later);
 assert.deepEqual(saved.airlineProfile.airportPreferences[0].operatingConfigurations,[config]);
 assert.deepEqual(saved.airlineProfile.dispatch,s.airlineProfile.dispatch);
 assert.equal(saved.revision,s.revision+1);
});

test("global airport profiles survive airline deletion, JSON roundtrip and founding a different airline",()=>{
 let s=buy(founded("sandbox"));
 const config={flow:"08",name:"East",runways:[{end:"08L",departure:true,arrival:true}]};
 const rule={name:"Future widebody",flow:"08",direction:"departure",runwayEnd:"08L",standIds:["node/4"],collectionWayId:"way/3",wayIds:[],modelIds:["a350-900"]};
 const taxi={routeMode:"network",direction:"departure",modelId:"a350-900",wayIds:["way/3"],speedKt:22.5};
 for(const a of [{type:"saveOperatingConfiguration",config},{type:"saveOperatingRule",rule},{type:"saveGateProfile",group:{name:"Schengen",standIds:["node/4"]}},{type:"saveTaxiPreference",route:taxi},{type:"setStandCode",featureId:"node/4",code:"E"}])s=transition(s,{...a,airportId:base.id},t);
 const expected=s.airportLibrary;
 assert.equal(expected.length,1);assert.equal(expected[0].taxiRoutes[0].modelId,"a350-900");
 s=transition(s,{type:"newGame",confirmed:true},t);
 assert.equal(s.airlineProfile,null);assert.deepEqual(s.airportLibrary,expected);
 s=readExport(JSON.parse(JSON.stringify(makeExport(s,t))),t,99);
 assert.deepEqual(s.airportLibrary,expected);
 for(const a of [{type:"selectAirline",airlineIcao:"DLH"},{type:"selectDifficulty",difficulty:"sandbox"}])s=transition(s,a,t);
 s=transition(s,{type:"configureGame",settings:s.airlineDraft.settings,reputation:s.airlineDraft.reputation},t);
 s=transition(s,{type:"selectDraftHomebase",homebase:other},t);
 s=transition(s,{type:"foundAirline"},t);
 assert.equal(s.airlineProfile.airlineIcao,"DLH");assert.equal(s.airlineProfile.fleet.length,0);assert.equal(s.airlineProfile.routes.length,0);
 assert.deepEqual(s.airlineProfile.airportPreferences,expected);
 s=transition(s,{type:"removeOperatingRule",airportId:base.id,name:rule.name,confirmed:true},t);
 assert.equal(s.airportLibrary[0].operatingRules,undefined);
 assert.equal(validateState(s).airlineProfile.airportPreferences[0].operatingRules,undefined);
});
test("legacy save migration keeps reusable airport rules but never transfers flight IDs",()=>{
 let s=buy(founded("sandbox"));
 const taxi={routeMode:"network",direction:"departure",modelId:"737-800",wayIds:["way/3"],speedKt:22.5};
 const legacy={...s,airlineProfile:{...s.airlineProfile,airportPreferences:[{airportId:base.id,stands:[],taxiRoutes:[taxi,{...taxi,routeId:44}]}]}};
 delete legacy.airportLibrary;
 const migrated=validateState(legacy);
 assert.equal(migrated.airportLibrary[0].taxiRoutes.length,1);
 assert.equal(migrated.airlineProfile.airportPreferences[0].taxiRoutes.length,2);
 const cleared=transition(migrated,{type:"newGame",confirmed:true},t);
 assert.equal(cleared.airportLibrary[0].taxiRoutes[0].routeId,undefined);
 assert.equal(cleared.airlineProfile,null);
 const noGlobal=validateState({...migrated,airportLibrary:[]});
 assert.equal(noGlobal.airlineProfile.airportPreferences[0].taxiRoutes.length,1);
 assert.equal(noGlobal.airlineProfile.airportPreferences[0].taxiRoutes[0].routeId,44);
});

test("airline cabin standard can be set before purchase, persists, and becomes default order cabin",()=>{
 let s=founded("sandbox");const cabin=updateCabin(model,defaultCabin(model),"business",{count:20});const original=s.airlineProfile;
 s=transition(s,{type:"saveAirlineCabin",modelId:model.id,cabin},t);
 assert.equal(s.airlineProfile.balance,original.balance);assert.deepEqual(s.airlineProfile.fleet,[]);assert.deepEqual(s.airlineProfile.routes,original.routes);
 const restored=readExport(JSON.parse(JSON.stringify(makeExport(s,t))),t,99);
 assert.deepEqual(airlineCabin(restored.airlineProfile,model),cabin);
 s=buy(restored);assert.deepEqual(s.airlineProfile.fleet[0].cabin,cabin);
 const individual=defaultCabin(model);s=buy(s,{registration:"XA-DEF",cabin:individual});assert.deepEqual(s.airlineProfile.fleet[1].cabin,individual);
 const before=s.airlineProfile.fleet, balance=s.airlineProfile.balance;
 s=transition(s,{type:"saveAirlineCabin",modelId:model.id,cabin:individual},t);
 assert.deepEqual(s.airlineProfile.fleet,before);assert.equal(s.airlineProfile.balance,balance);assert.deepEqual(airlineCabin(s.airlineProfile,model),individual);
});
test("airline cabin standards reject duplicate, unknown and invalid configurations; old saves default safely",()=>{
 const s=founded("sandbox"),cabin=defaultCabin(model),entry={modelId:model.id,cabin};
 assert.deepEqual(airlineCabin(s.airlineProfile,model),cabin);assert.throws(()=>validateAirlineCabins([entry,entry]));assert.throws(()=>validateAirlineCabins([{...entry,modelId:"unknown"}]));
 assert.throws(()=>transition(s,{type:"saveAirlineCabin",modelId:model.id,cabin:{...cabin,economy:{count:0,style:"standard"}}},t));
});

test("first confirmed purchase defines standard; later custom cabin is individual unless explicitly promoted",()=>{
 let s=founded("sandbox");const cabin=updateCabin(model,defaultCabin(model),"business",{count:20}),individual=defaultCabin(model);
 s=buy(s,{cabin});assert.deepEqual(airlineCabin(s.airlineProfile,model),cabin);
 s=buy(s,{registration:"XA-DEF",cabin:individual});assert.deepEqual(airlineCabin(s.airlineProfile,model),cabin);
 s=buy(s,{registration:"XA-GHI",cabin:individual,makeAirlineStandard:true});assert.deepEqual(airlineCabin(s.airlineProfile,model),individual);assert.deepEqual(s.airlineProfile.fleet[0].cabin,cabin);
});

import {purchaseAircraftCart,cartAction,previewAircraftCart} from "../src/fleet.js";
test("mixed cart previews canonical prices and standard cabins without mutating profile",()=>{
 const p=founded("sandbox").airlineProfile,other=getAircraft("a320neo"),orders=[{modelId:model.id,registrations:["XA-CAR"],deliveryStandIds:["node/1"],liveryId:null,cabin:defaultCabin(model)},{modelId:other.id,registrations:["XA-CAS"],deliveryStandIds:["node/2"],liveryId:null,cabin:defaultCabin(other)}],before=JSON.stringify(p);
 const preview=previewAircraftCart(p,orders),next=purchaseAircraftCart(p,cartAction(orders),t);
 assert.equal(preview.quantity,2);assert.equal(preview.total,next.fleet.reduce((s,a)=>s+a.pricePaid,0));assert.equal(JSON.stringify(p),before);assert.deepEqual(next.fleet.map(a=>a.modelId),[model.id,other.id]);assert.deepEqual(airlineCabin(next,other),defaultCabin(other));
 assert.throws(()=>purchaseAircraftCart(p,cartAction([orders[0],{...orders[1],deliveryStandIds:["node/1"]}]),t));
 assert.throws(()=>purchaseAircraftCart(p,cartAction([orders[0],{...orders[1],registrations:["XACAR"]}]),t));assert.equal(JSON.stringify(p),before);
 const limited=founded().airlineProfile;assert.throws(()=>purchaseAircraftCart(limited,cartAction(orders),t));assert.equal(limited.fleet.length,0);
});

test("cart checkout rejects unavailable delivery geometry without committing any aircraft or balance",()=>{const s=founded("sandbox"),before=JSON.stringify(s),orders=[{modelId:model.id,registrations:["XA-CAT"],deliveryStandIds:["node/1"],liveryId:null,cabin:defaultCabin(model)},{modelId:"a320neo",registrations:["XA-CAU"],deliveryStandIds:["node/2"],liveryId:null,cabin:defaultCabin(getAircraft("a320neo"))}];assert.throws(()=>transition(s,cartAction(orders),t,{stands:{[base.id]:[]}}));assert.equal(JSON.stringify(s),before);});


test("purchase and saved configuration retain taxi speed, subsequent type purchases reuse it",()=>{
 let s=buy(founded("sandbox"),{maxTaxiSpeedKt:22});
 const a=s.airlineProfile.fleet[0];
 assert.equal(a.maxTaxiSpeedKt,22);
 s=buy(s,{registration:"XA-TAX"});
 assert.equal(s.airlineProfile.fleet[1].maxTaxiSpeedKt,22);
 s=transition(s,{type:"saveAircraftTemplate",modelId:a.modelId,name:"Taxi standard",cabin:a.cabin,options:a.options,maxTaxiSpeedKt:22},t);
 const restored=readExport(makeExport(s,t),t,99);
 assert.equal(restored.airlineProfile.aircraftTemplates[0].maxTaxiSpeedKt,22);
 assert.equal(restored.airlineProfile.fleet[0].maxTaxiSpeedKt,22);
 assert.throws(()=>buy(s,{registration:"XA-BAD",maxTaxiSpeedKt:36}));
 const orders=[{modelId:model.id,registrations:["XA-TX2"],deliveryStandIds:["node/1"],liveryId:null,cabin:defaultCabin(model),maxTaxiSpeedKt:18}];
 const preview=previewAircraftCart(s.airlineProfile,orders);
 assert.equal(preview.profile.fleet.at(-1).maxTaxiSpeedKt,18);
 assert.equal(s.airlineProfile.fleet[0].maxTaxiSpeedKt,22);
});
