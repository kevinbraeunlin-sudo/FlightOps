// Diagnose the exact reported stand on the published geometry, without claiming
// to reproduce the owner's local profile, aircraft type, wind or package version.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog,standCapacitySuitable,validateStand} from "../src/gatePlanning.js";
import {getAircraft} from "../src/aircraft.js";
import {planGroundArrival} from "../src/groundArrival.js";
import manifest from "../src/reference-data/EDDF-lead-ins.json" with {type:"json"};
import {rankedRunways} from "../src/runwayPlanning.js";
import {planGroundDeparture} from "../src/groundMovement.js";
const cat=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(cat.airports.find(r=>[r[1],r[2],r[4]].includes("EDDF")));
const ground=normalizeStaticPack(JSON.parse(readFileSync(process.argv[2],"utf8")),home,Date.UTC(2026,11,8));
const stands=standCatalog(ground,"EDDF"),stand=stands.find(s=>s.label==="A15");
assert.ok(stand,"EDDF A15 not found in published stand catalogue");
console.log("EDDF A15 stand geometry:",JSON.stringify(stand));
for(const modelId of ["a319-100","a321neo","a350-900"]){
 const ends=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId});
 assert.ok(ends.length,"Missing permitted EDDF runways");
 const result=ends.map(end=>{const plan=planGroundDeparture(ground,{airportPreferences:[]},home.id,modelId,stand,end,null,null,null,null,1,false);return {end:end.ident,connected:!!plan,...(plan?{taxiSeconds:Math.round(plan.ground.durationMs/1000),mode:plan.ground.departure?.mode}: {})};});
 console.log("EDDF A15 "+modelId+" default profile:",JSON.stringify(result));
}

const connected=manifest.rows.map(rule=>{
 const s=stands.find(s=>s.id===rule.featureId),feature=ground.features.find(f=>f.id===rule.featureId);
 return {label:rule.ref,position:!!s?.position,code:s?.standCode??null,repairM:feature?.simulationLeadInGapM??null};
});
console.log("EDDF repaired stand geometry:",JSON.stringify(connected));
for(const label of ["A50","A52","A54","A58","A62","A68","A69"]){
 const s=stands.find(s=>s.label===label);
 assert.ok(s?.position&&s.accessPath?.length>=2,"Missing repaired geometry at "+label);
}
for(const label of ["A54","A58","A62"]){
 const s=stands.find(s=>s.label===label);
 assert.equal(s.standCode,"F");
 assert.ok(standCapacitySuitable(s,getAircraft("a380-800"),false));
}
const profile={airportPreferences:[]};
for(const [label,modelId] of [["A50","a350-900"],["A52","a350-900"],["A54","a380-800"],["A58","a380-800"],["A62","a380-800"],["A68","a350-900"],["A69","a350-900"]]){
 const s=stands.find(s=>s.label===label),dep=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId}),arr=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"arrival",modelId});
 const out=dep.filter(end=>!!planGroundDeparture(ground,profile,home.id,modelId,s,end,null,null,null,null,1,false)).map(end=>end.ident);
 const incoming=arr.filter(end=>!!planGroundArrival(ground,profile,home.id,modelId,s,end,home.elevationFt,null,null,null,1,false)).map(end=>end.ident);
 console.log("EDDF repaired stand route diagnostic:",JSON.stringify({label,modelId,departure:out,arrival:incoming}));
}

const through=stands.filter(s=>s.driveThrough);
console.log("EDDF V drive-through catalogue:",JSON.stringify({total:through.length,provisional:through.filter(s=>s.provisionalThrough).length,labels:through.map(s=>s.label),unresolved:stands.filter(s=>/^V\s*\d/.test(s.label)&&!s.position).map(s=>s.label)}));
for(const label of ["D4","D5","D8","E2","E5","E6","E9","C13","C14","B27"]){
 assert.ok(stands.find(s=>s.label===label)?.position,"Missing additional terminal stand "+label);
}
for(const label of ["V 120","V 125","V 130","V 134","V 136","V155","V158","V170"]){
 const s=stands.find(s=>s.label===label);
 assert.ok(s?.driveThrough,"Missing drive-through stand "+label);
 const saved=validateStand(s);assert.equal(saved.driveThrough,true);
 const dep=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId:"a319-100"}),arr=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"arrival",modelId:"a319-100"});
 const out=dep.map(end=>({end:end.ident,plan:planGroundDeparture(ground,profile,home.id,"a319-100",s,end,null,null,null,null,1,false)})).filter(x=>x.plan);
 const incoming=arr.map(end=>({end:end.ident,plan:planGroundArrival(ground,profile,home.id,"a319-100",s,end,home.elevationFt,null,null,null,1,false)})).filter(x=>x.plan);
 assert.ok(out.every(x=>x.plan.ground.departure.mode==="rollout"),"V stand must never push back");
 console.log("EDDF drive-through routes:",JSON.stringify({label,departure:out.map(x=>x.end),arrival:incoming.map(x=>x.end)}));
}

const families=["F","W","G","H","J","K","V"];
for(const family of families){
 const group=stands.filter(s=>new RegExp("^"+family+"\\s*\\d").test(s.label));
 console.log("EDDF stand family coverage:",JSON.stringify({family,total:group.length,connected:group.filter(s=>s.position).length,unresolved:group.filter(s=>!s.position).map(s=>s.label)}));
}
for(const label of ["F221","F223","F224","F225","F232","F233","F234","F235","G1","H6","J10","K6","V143","V144"]){
 const s=stands.find(s=>s.label===label);
 if(!s?.position){console.log("EDDF cargo and remaining V diagnostic:",JSON.stringify({label,geometry:false}));continue;}
 const modelId=standCapacitySuitable(s,getAircraft("a350-900"),false)?"a350-900":"a319-100";
 const dep=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId}),arr=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"arrival",modelId});
 const out=dep.map(end=>({end:end.ident,plan:planGroundDeparture(ground,profile,home.id,modelId,s,end,null,null,null,null,1,false)})).filter(x=>x.plan);
 if(s.driveThrough)assert.ok(out.every(x=>x.plan.ground.departure.mode==="rollout"),"Drive-through must not push back");
 const incoming=arr.filter(end=>!!planGroundArrival(ground,profile,home.id,modelId,s,end,home.elevationFt,null,null,null,1,false)).map(end=>end.ident);
 console.log("EDDF cargo and remaining V diagnostic:",JSON.stringify({label,modelId,code:s.standCode??null,departure:out.map(x=>x.end),arrival:incoming,estimated:s.provisionalThrough??false}));
}

for(const label of ["B23","B 42","V143","V144"]){
 const s=stands.find(s=>s.label===label);
 assert.ok(s?.position&&s.requiresPushback&&!s.driveThrough,"Missing pushback stand "+label);
 assert.equal(validateStand(s).requiresPushback,true);
 const modelId=standCapacitySuitable(s,getAircraft("a350-900"),false)?"a350-900":"a319-100";
 const dep=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId}),arr=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"arrival",modelId});
 const out=dep.map(end=>({end:end.ident,plan:planGroundDeparture(ground,profile,home.id,modelId,s,end,null,null,null,null,1,false)})).filter(x=>x.plan);
 const incoming=arr.filter(end=>!!planGroundArrival(ground,profile,home.id,modelId,s,end,home.elevationFt,null,null,null,1,false)).map(end=>end.ident);
 assert.ok(out.every(x=>x.plan.ground.departure.mode==="pushback"),"Incorrect departure mode "+label);
 console.log("EDDF final stand diagnostic:",JSON.stringify({label,modelId,heading:s.heading,departure:out.map(x=>x.end),arrival:incoming,mode:"pushback"}));
}

// Composite A26/A28 guide lines must resolve to one selectable stand each.
for(const [label,id] of [["A26","way/1081872070"],["A28","way/542816768"]]){
 const s=stands.find(x=>x.label===label);assert.ok(s?.position&&s.requiresPushback&&s.id===id,"Unresolved composite stand "+label);assert.equal(stands.filter(x=>x.label===label).length,1);assert.equal(validateStand(s).requiresPushback,true);
 const out=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId:"a319-100"}).filter(end=>!!planGroundDeparture(ground,profile,home.id,"a319-100",s,end,null,null,null,null,1,false)).map(e=>e.ident);
 console.log("EDDF composite stand:",JSON.stringify({label,position:s.position,departure:out}));
}
assert.ok(!stands.some(s=>s.label==="A26 A28"),"Shared guide line must not be selectable as independent stand");

// A11 is at the mapped N5 dead end. Diagnose actual reverse distance rather
// than claiming that a short alignment alone eliminates the whole reposition.
const a11=stands.find(s=>s.label==="A11");assert.ok(a11?.position,"EDDF A11 mapped stand missing");
for(const modelId of ["a319-100","a320neo","a321neo","a350-900"]){const ends=rankedRunways(details.runways[home.id],null,90,{airport:home,operation:"departure",modelId});const result=ends.map(end=>{const x=planGroundDeparture(ground,profile,home.id,modelId,a11,end,null,null,null,null,1,false);const reverse=x?.ground.departure?.reverse;return {end:end.ident,connected:!!x,reversePoints:reverse?.length??0,reverseDistanceM:reverse?Math.round(reverse.slice(1).reduce((s,p,i)=>s+Math.hypot((p.lat-reverse[i].lat)*110574,(p.lng-reverse[i].lng)*111320*Math.cos(p.lat*Math.PI/180)),0)):null};});console.log("EDDF A11 compact pushback diagnostic:",JSON.stringify({modelId,result}));}
