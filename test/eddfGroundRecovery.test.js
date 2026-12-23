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
test("EDDF A11 compact pushback connects the mapped departure without relocating the aircraft",()=>{
 const rw=data.features.find(f=>f.id===request.runwayId);
 const shortest=computeTaxiRoute(data,{...request,routeMode:"network",blockedNodeIds:rw.nodeIds.filter(n=>n!==request.runwayNodeId)});
 const push=mappedPushback(data,stand,shortest.nodes,runway.ident,{mode:"auto",directions:[]},"a321-200");
 assert.ok(push,"compact pushback now supports the shortest mapped route");
 assert.ok(distance(push.reverse[0],stand.position)<1e-8);
 assert.ok(distance(push.reverse.at(-1),push.forward[0])<1e-7);
 const plan=planGroundDeparture(data,profile,1,"a321-200",stand,runway,request);
 assert.ok(plan);assert.equal(plan.runwayNodeId,request.runwayNodeId);
 assert.ok(distance(plan.ground.departure.reverse.at(-1),plan.ground.points[0])<1e-7);
 for(let i=1;i<plan.path.nodes.length;i++)assert.ok(data.graph.edges.some(e=>e.from===plan.path.nodes[i-1]&&e.to===plan.path.nodes[i]||e.to===plan.path.nodes[i-1]&&e.from===plan.path.nodes[i]),"mapped graph edge required");
 assert.ok(plan.ground.durationMs<45*60000);
 assert.ok(distance(plan.ground.departure.reverse[0],stand.position)<1e-8);
 assert.ok(distance(plan.ground.points.at(-1),plan.runway.threshold)<1e-7);
 const motion=buildGroundPlan(plan.ground.points,plan.ground.speedKt,plan.ground.version,plan.ground.modelId,plan.ground.departure);
 assert.equal(motion.durationMs,plan.ground.durationMs);
});
test("EDDF departure preview stays operational; saved typed paths are inactive, explicit preview paths still work",()=>{
 const preview=automaticTaxiPath(data,{...request,modelId:"a321-200"},stand,profile,1);
 assert.equal(preview.operational,true);
 const generic={...request,modelId:null,speedKt:20};
 const typed={...request,modelId:"a321-200",speedKt:25};
 const p={airportPreferences:[{airportId:1,taxiRoutes:[generic,typed]}]};
 const plan=planGroundDeparture(data,p,1,"a321-200",stand,runway);
 assert.ok(plan);assert.equal(plan.ground.speedKt,22.5);
 const other=planGroundDeparture(data,p,1,"a319-100",stand,runway);
 assert.ok(other);assert.equal(other.ground.speedKt,22.5);
 const explicit=planGroundDeparture(data,profile,1,"a321-200",stand,runway,typed);
 assert.ok(explicit);assert.equal(explicit.ground.speedKt,25);
 const explicitOther=planGroundDeparture(data,profile,1,"a319-100",stand,runway,generic);
 assert.ok(explicitOther);assert.equal(explicitOther.ground.speedKt,20);
 assert.deepEqual(p.airportPreferences[0].taxiRoutes,[generic,typed]);
});
