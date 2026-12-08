// Diagnose the exact reported stand on the published geometry, without claiming
// to reproduce the owner's local profile, aircraft type, wind or package version.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog,standCapacitySuitable} from "../src/gatePlanning.js";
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
