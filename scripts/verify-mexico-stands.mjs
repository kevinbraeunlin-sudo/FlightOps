import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog,standCapacitySuitable,validateStand} from "../src/gatePlanning.js";
import {getAircraft} from "../src/aircraft.js";
import {planGroundArrival} from "../src/groundArrival.js";
import {planGroundDeparture} from "../src/groundMovement.js";
import {rankedRunways} from "../src/runwayPlanning.js";
const cat=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(cat.airports.find(r=>[r[1],r[2],r[4]].includes("MMMX")));
const ground=normalizeStaticPack(JSON.parse(readFileSync(process.argv[2],"utf8")),home,Date.now()),stands=standCatalog(ground,"MMMX");
const repaired=ground.features.filter(f=>f.simulationLeadInSource);
console.log("MMMX catalogue:",JSON.stringify({total:stands.length,located:stands.filter(s=>s.position).length,repaired:repaired.length,wide:stands.filter(s=>["E","F"].includes(s.standCode)).map(s=>({label:s.label,code:s.standCode,located:!!s.position})),unresolved:stands.filter(s=>!s.position&&!s.label.includes("/")).map(s=>s.label)}));
assert.ok(repaired.length>=60,"MMMX shared mapped lead-ins missing");
const profile={airportPreferences:[]};
for(const [label,modelId,code] of [["18","a330-200","E"],["22","a330-200","E"],["31A","a350-900","E"],["52A","a330-200","E"],["55A","a350-900","E"],["57A","a350-900","E"],["58A","a350-900","E"],["35A","a380-800","F"],["26","747-8","F"],["34A","747-8","F"]]){
 const s=stands.find(s=>s.label===label);assert.equal(s?.standCode,code,label);
 assert.ok(s.position&&s.accessPath?.length>=2,label+" lacks mapped stand access");validateStand(s);
 assert.ok(standCapacitySuitable(s,getAircraft(modelId),false),label+" capacity");
 const out=rankedRunways(details.runways[home.id],null,50,{airport:home,operation:"departure",modelId}).filter(end=>!!planGroundDeparture(ground,profile,home.id,modelId,s,end,null,null,null,null,1,false)).map(end=>end.ident);
 const incoming=rankedRunways(details.runways[home.id],null,50,{airport:home,operation:"arrival",modelId}).filter(end=>!!planGroundArrival(ground,profile,home.id,modelId,s,end,home.elevationFt,null,null,null,1,false)).map(end=>end.ident);
 console.log("MMMX route diagnostic:",JSON.stringify({label,modelId,departure:out,arrival:incoming}));
 // A geometrically connected stand is not yet a certified operational route.
}
