import test from "node:test";
import assert from "node:assert/strict";
import {fleetRows,summarizeFleet,filterFleet,groupOwnedAircraftTypes} from "../src/fleetPresentation.js";
import {readFileSync} from "node:fs";
const at=Date.UTC(2026,11,14),H=3600000,a={id:1,iata:"MUC",name:"Munich"},b={id:2,iata:"HAM",name:"Hamburg"};
const one={id:1,modelId:"a320neo",registration:"D-AAAA",location:a,acquiredAt:at-H},two={...one,id:2,registration:"D-BBBB"},three={...one,id:3,modelId:"a318-100",registration:"D-CCCC"};
const p={fleet:[one,two,three]},flight={routeId:1,number:"100",origin:a,destination:b,aircraftId:1,scheduled:at+H,departure:at+H,arrival:at+2*H};
test("POE location and upcoming assignment use authoritative state, never purchase location in flight",()=>{
 const view={active:true,at,tails:[{id:1,phase:"Airborne",airport:null,last:{...flight,actual:{OUT:at-H}}},{id:2,phase:"Parked",airport:b,stand:{label:"A12"}}],flights:[{...flight,actual:{}},{...flight,routeId:2,scheduled:at-H,actual:{OUT:at-H,IN:at}}]};
 const rows=fleetRows(p,view,[],at,{poe:true});
 assert.equal(rows[0].location,"En route");assert.equal(rows[0].airport,null);assert.equal(rows[0].next.number,"100");
 assert.equal(rows[1].location,"HAM");assert.equal(rows[1].stand.label,"A12");assert.equal(rows[2].category,"unknown");assert.equal(rows[2].airport,null);
 assert.equal(summarizeFleet(rows).find(g=>g.id==="a320neo").airborne,1);
 assert.deepEqual(filterFleet(rows,{location:"2"}).map(r=>r.aircraft.id),[2]);
});
test("legacy committed records win over projections and stale forecast is hidden",()=>{
 const view={active:true,at,tails:[{id:1,status:"Parked",airport:b}],flights:[flight]};
 const rows=fleetRows(p,view,[{...flight,number:"duplicate"},{...flight,routeId:2,scheduled:at+3*H,departure:at+3*H,number:"102"}],at);
 assert.equal(rows[0].duties.length,2);assert.equal(rows[0].next.source,"record");assert.equal(rows[0].duties[1].source,"forecast");
 assert.equal(fleetRows(p,{...view,catchingUp:true},[{...flight,routeId:2}],at)[0].duties.length,1);
 assert.equal(filterFleet(rows,{query:"Hamburg",status:"parked"})[0].aircraft.id,1);
 assert.equal(filterFleet(rows,{sort:"next"})[0].aircraft.id,1);
});
test("pre-start POE fleet shows setup locations, not operating assignments",()=>{
 const rows=fleetRows(p,{active:false,at,tails:[],flights:[]},[flight],at,{poe:true});
 assert.ok(rows.every(r=>r.category==="setup"&&r.location==="MUC"&&r.next===null));
 assert.equal(summarizeFleet(rows).length,2);
});

test("schedule picker groups only owned aircraft and preserves cabin configurations",()=>{
 const fleet=[{...one,cabin:{economy:{count:100}}},{...two,cabin:{economy:{count:140}}},three];
 const groups=groupOwnedAircraftTypes(fleet),legacy=summarizeFleet(fleetRows({fleet},null,[],at));
 assert.deepEqual(groups.map(g=>g.id),legacy.map(g=>g.id));
 assert.deepEqual(groups.find(g=>g.id==="a320neo").aircraft.map(a=>a.cabin.economy.count),[100,140]);
 assert.deepEqual(groupOwnedAircraftTypes([]),[]);
 assert.equal(groupOwnedAircraftTypes([{modelId:"unknown"}])[0].model,null);
});
test("selected aircraft card uses a readable dark-panel selection rather than primary action styling",()=>{
 const picker=readFileSync(new URL("../src/FlightAircraftPicker.tsx",import.meta.url),"utf8");
 const css=readFileSync(new URL("../src/style.css",import.meta.url),"utf8");
 assert.match(picker,/selected\?"selected":""/);
 assert.doesNotMatch(picker,/selected primary/);
 assert.match(css,/\.flight-aircraft-card\.selected\{[^}]*background:#213b4b;[^}]*color:#edf3fa/);
 assert.match(css,/\.flight-aircraft-card\.selected \.compact-title>span\{color:#66d5b3/);
});
