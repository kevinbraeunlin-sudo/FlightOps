import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {unpackAirport} from "../src/airportData.js";
import {normalizeStaticPack} from "../src/staticInfrastructure.js";
import {standCatalog} from "../src/gatePlanning.js";
import {planGroundDeparture} from "../src/groundMovement.js";
import {rankedRunways} from "../src/runwayPlanning.js";
import {runwayConnections} from "../src/taxiRouting.js";
import {stuttgart07Policy} from "../src/eddsRunwayEntry.js";
const cat=JSON.parse(readFileSync("src/generated/airports.json","utf8")),details=JSON.parse(readFileSync("src/generated/airport-details.json","utf8"));
const home=unpackAirport(cat.airports.find(r=>[r[1],r[2],r[4]].includes("EDDS")));
const data=normalizeStaticPack(JSON.parse(readFileSync(process.argv[2],"utf8")),home,Date.now());
const runway=rankedRunways(details.runways[home.id],null,70,{airport:home,operation:"departure",modelId:"a320neo"}).find(r=>r.ident==="07");
assert.equal(data.eddsRunwayRevision,1);assert.ok(runwayConnections(data,"way/164016757").includes(2990065497));
const profile={airportPreferences:[]},stands=standCatalog(data,"EDDS").filter(s=>s.position),found={};
for(const stand of stands){const policy=stuttgart07Policy(data,home.id,"07",stand),way=policy.wayIds[0];if(policy.wayIds.length!==1||found[way])continue;const plan=planGroundDeparture(data,profile,home.id,"a320neo",stand,runway,null,null,null,null,1);if(!plan)continue;assert.equal(plan.runwayNodeId,2990065497);assert.equal(plan.path.edges.at(-1).wayId,way);assert.ok(plan.alternatives.every(p=>p.runwayNodeId===2990065497&&p.path.edges.at(-1).wayId===way));found[way]={stand:stand.label,entry:plan.runwayNodeId,remainingFt:plan.runway.lengthFt};}
console.log("EDDS 07 mapped same-side samples",JSON.stringify(found));assert.ok(found["way/198510864"],"No mapped north K sample");assert.ok(found["way/198510865"],"No mapped south Y sample");
