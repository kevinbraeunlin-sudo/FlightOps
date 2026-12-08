// Diagnose the exact reported stand on the published geometry, without claiming
// to reproduce the owner's local profile, aircraft type, wind or package version.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog} from "../src/gatePlanning.js";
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
