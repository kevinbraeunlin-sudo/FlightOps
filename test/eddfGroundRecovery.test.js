import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {planGroundDeparture,buildGroundPlan,groundDeparturePosition} from "../src/groundMovement.js";
import {automaticTaxiPath} from "../src/automaticTaxiPlanner.js";
import {computeTaxiRoute} from "../src/taxiRouting.js";
import {mappedPushback} from "../src/standDeparture.js";
import {distance} from "../src/runwayPlanning.js";

// Reduced regression geometry from the project's EDDF OpenStreetMap airport pack.
// OSM contributors, ODbL: https://www.openstreetmap.org/copyright
const {data,stand,runway,request}=JSON.parse(readFileSync(new URL("./fixtures/eddf-a11-07c.json",import.meta.url),"utf8"));
const profile={airportPreferences:[]};
test("EDDF A11 recovers a usable mapped departure via an alternate branch",()=>{
 const rw=data.features.find(f=>f.id===request.runwayId);
 const shortest=computeTaxiRoute(data,{...request,routeMode:"network",blockedNodeIds:rw.nodeIds.filter(n=>n!==request.runwayNodeId)});
 assert.equal(mappedPushback(data,stand,shortest.nodes,runway.ident,{mode:"auto",directions:[]},"a321-200"),null);
 const plan=planGroundDeparture(data,profile,1,"a321-200",stand,runway,request);
 assert.ok(plan);assert.notDeepEqual(plan.path.nodes,shortest.nodes);
 assert.ok(plan.ground.durationMs<45*60000);
 assert.ok(distance(plan.ground.departure.reverse[0],stand.position)<1e-8);
 assert.ok(distance(plan.ground.points.at(-1),plan.runway.threshold)<1e-7);
 const motion=buildGroundPlan(plan.ground.points,plan.ground.speedKt,plan.ground.version,plan.ground.modelId,plan.ground.departure);
 assert.equal(motion.durationMs,plan.ground.durationMs);
});
test("typed departure preview uses the same physical route as dispatch and typed rules win",()=>{
 const preview=automaticTaxiPath(data,{...request,modelId:"a321-200"},stand,profile,1);
 assert.equal(preview.operational,true);
 const generic={...request,modelId:null,speedKt:20};
 const typed={...request,modelId:"a321-200",speedKt:25};
 const p={airportPreferences:[{airportId:1,taxiRoutes:[generic,typed]}]};
 const plan=planGroundDeparture(data,p,1,"a321-200",stand,runway);
 assert.ok(plan);assert.equal(plan.ground.speedKt,25);
 const other=planGroundDeparture(data,p,1,"a319-100",stand,runway);
 assert.ok(other);assert.equal(other.ground.speedKt,20);
});
